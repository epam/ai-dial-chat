import {
  ResourceAccess,
  ReportClientChannelDtoResultEnum,
} from '@epam/ai-dial-chat-api-client';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getApiErrorDetails } from '../../api-error/api-error';
import {
  isResourceConsentReportExpired,
  shouldAutoDenyResourceConsent,
} from '../../shared/client-channel';
import type {
  ResourceConsentAnnouncement,
  ResourceConsentInterruptRow,
  UseResourceConsentInterruptOptions,
  UseResourceConsentInterruptResult,
} from '../models';
import {
  ResourceConsentAnnouncementKind,
  ResourceConsentRowError,
} from '../types';

interface RowState extends ResourceConsentInterruptRow {
  queuedEventIds: string[];
  channelId?: string | null;
  loadController?: AbortController;
  reportResult: ReportClientChannelDtoResultEnum;
  resolution: ResourceConsentAnnouncementKind;
  hasExpiredReport: boolean;
}

/** Groups consent questions by application and runs cancellable reads and decision reports. */
export const useResourceConsentInterrupt = (
  options: UseResourceConsentInterruptOptions,
): UseResourceConsentInterruptResult => {
  const optionsRef = useRef(options);
  useLayoutEffect(() => {
    optionsRef.current = options;
  });
  const rowStatesRef = useRef(new Map<string, RowState>());
  const resolvedIdsRef = useRef(new Set<string>());
  const channelRef = useRef(options.channelId);
  const mountedRef = useRef(true);
  const [rows, setRows] = useState<ResourceConsentInterruptRow[]>([]);
  const [announcement, setAnnouncement] =
    useState<ResourceConsentAnnouncement>();

  const isCurrent = useCallback(
    (row: RowState) =>
      mountedRef.current &&
      rowStatesRef.current.get(row.id) === row &&
      optionsRef.current.channelId === row.channelId,
    [],
  );

  const publish = useCallback(() => {
    if (!mountedRef.current) return;
    setRows(
      Array.from(rowStatesRef.current.values(), (row) => ({
        id: row.id,
        eventIds: [...row.eventIds],
        access: [...row.access],
        isAdminConsented: row.isAdminConsented,
        isLoading: row.isLoading,
        loadError: row.loadError,
        isProcessing: row.isProcessing,
        isReportRetry: row.isReportRetry,
        error: row.error,
      })),
    );
  }, []);

  const load = useCallback(
    async (row: RowState) => {
      row.loadController?.abort();
      const controller = new AbortController();
      row.loadController = controller;
      row.isLoading = true;
      row.loadError = undefined;
      publish();
      try {
        const status = await optionsRef.current.getConsent(
          row.id,
          controller.signal,
        );
        if (!isCurrent(row) || controller.signal.aborted) return;
        row.access = [
          ...(status.entries.find((entry) => entry.url === '*')?.access ?? [
            ResourceAccess.Read,
            ResourceAccess.Write,
          ]),
        ];
        row.isAdminConsented = status.adminConsented;
      } catch {
        if (!isCurrent(row) || controller.signal.aborted) return;
        row.loadError = ResourceConsentRowError.LoadFailed;
      } finally {
        if (isCurrent(row) && !controller.signal.aborted) {
          row.isLoading = false;
          publish();
        }
      }
    },
    [isCurrent, publish],
  );

  const denyForeignApplication = useCallback(
    async (eventId: string, channelId?: string | null) => {
      try {
        await optionsRef.current.reportEvent(
          eventId,
          ReportClientChannelDtoResultEnum.Denied,
          channelId,
        );
      } catch {
        return;
      }
    },
    [],
  );

  useEffect(() => {
    if (channelRef.current !== options.channelId) {
      rowStatesRef.current.forEach((row) => row.loadController?.abort());
      rowStatesRef.current.clear();
      resolvedIdsRef.current.clear();
      channelRef.current = options.channelId;
      setAnnouncement(undefined);
    }
    const pendingIds = new Set(options.pendingEvents.map((event) => event.id));
    for (const id of resolvedIdsRef.current) {
      if (!pendingIds.has(id)) resolvedIdsRef.current.delete(id);
    }
    const applications = new Set<string>();
    for (const event of options.pendingEvents) {
      if (resolvedIdsRef.current.has(event.id)) continue;
      if (shouldAutoDenyResourceConsent(event)) {
        resolvedIdsRef.current.add(event.id);
        void denyForeignApplication(event.id, options.channelId);
        continue;
      }
      applications.add(event.askingAppId);
      let row = rowStatesRef.current.get(event.askingAppId);
      if (!row) {
        row = {
          id: event.askingAppId,
          eventIds: [],
          queuedEventIds: [],
          access: [ResourceAccess.Read, ResourceAccess.Write],
          isAdminConsented: false,
          isLoading: true,
          isProcessing: false,
          isReportRetry: false,
          channelId: options.channelId,
          hasExpiredReport: false,
          reportResult: ReportClientChannelDtoResultEnum.Denied,
          resolution: ResourceConsentAnnouncementKind.Refused,
        };
        rowStatesRef.current.set(row.id, row);
        row.eventIds.push(event.id);
        load(row);
      } else if (
        !row.eventIds.includes(event.id) &&
        !row.queuedEventIds.includes(event.id)
      ) {
        if (
          row.reportResult === ReportClientChannelDtoResultEnum.Denied &&
          (row.isProcessing || row.isReportRetry)
        ) {
          row.queuedEventIds.push(event.id);
        } else {
          row.eventIds.push(event.id);
        }
      }
    }
    for (const [application, row] of rowStatesRef.current) {
      row.queuedEventIds = row.queuedEventIds.filter((id) =>
        pendingIds.has(id),
      );
      if (!applications.has(application) && !row.isProcessing) {
        row.loadController?.abort();
        rowStatesRef.current.delete(application);
      }
    }
    publish();
  }, [
    options.pendingEvents,
    options.channelId,
    denyForeignApplication,
    load,
    publish,
  ]);

  useEffect(() => {
    mountedRef.current = true;
    const rowStates = rowStatesRef.current;
    return () => {
      mountedRef.current = false;
      rowStates.forEach((row) => row.loadController?.abort());
      rowStates.clear();
    };
  }, []);

  const report = useCallback(
    async (row: RowState) => {
      const attempted = new Set<string>();
      while (isCurrent(row)) {
        const eventId = row.eventIds.find((id) => !attempted.has(id));
        if (!eventId) break;
        attempted.add(eventId);
        try {
          await optionsRef.current.reportEvent(
            eventId,
            row.reportResult,
            row.channelId,
          );
        } catch (error) {
          const { status } = await getApiErrorDetails(error);
          if (!isCurrent(row)) return;
          if (!isResourceConsentReportExpired(status)) continue;
          row.hasExpiredReport = true;
        }
        if (!isCurrent(row)) return;
        if (
          optionsRef.current.pendingEvents.some((event) => event.id === eventId)
        )
          resolvedIdsRef.current.add(eventId);
        row.eventIds = row.eventIds.filter((id) => id !== eventId);
      }
      if (!isCurrent(row)) return;
      row.isProcessing = false;
      if (row.eventIds.length) {
        row.isReportRetry = true;
        row.error = ResourceConsentRowError.ReportFailed;
      } else {
        setAnnouncement({
          kind: row.hasExpiredReport
            ? ResourceConsentAnnouncementKind.Expired
            : row.resolution,
          name: optionsRef.current.getApplicationName?.(row.id) ?? row.id,
        });
        if (row.queuedEventIds.length) {
          row.eventIds = row.queuedEventIds;
          row.queuedEventIds = [];
          row.isReportRetry = false;
          row.error = undefined;
          row.hasExpiredReport = false;
          row.reportResult = ReportClientChannelDtoResultEnum.Denied;
          row.resolution = ResourceConsentAnnouncementKind.Refused;
          load(row);
        } else {
          rowStatesRef.current.delete(row.id);
        }
      }
      publish();
    },
    [isCurrent, load, publish],
  );

  const allow = useCallback(
    async (rowId: string) => {
      const row = rowStatesRef.current.get(rowId);
      if (
        !row ||
        !isCurrent(row) ||
        row.isLoading ||
        row.loadError ||
        row.isProcessing ||
        row.isReportRetry
      )
        return;
      row.isProcessing = true;
      row.reportResult = ReportClientChannelDtoResultEnum.Success;
      row.resolution = ResourceConsentAnnouncementKind.Allowed;
      publish();
      try {
        await optionsRef.current.grantConsent(row.id, [...row.access]);
      } catch {
        if (!isCurrent(row)) return;
        row.reportResult = ReportClientChannelDtoResultEnum.Denied;
        row.resolution = ResourceConsentAnnouncementKind.GrantFailed;
      }
      if (isCurrent(row)) await report(row);
    },
    [isCurrent, publish, report],
  );

  const refuse = useCallback(
    async (rowId: string) => {
      const row = rowStatesRef.current.get(rowId);
      if (!row || !isCurrent(row) || row.isProcessing || row.isReportRetry)
        return;
      row.loadController?.abort();
      row.isLoading = false;
      row.isProcessing = true;
      row.reportResult = ReportClientChannelDtoResultEnum.Denied;
      row.resolution = ResourceConsentAnnouncementKind.Refused;
      row.error = undefined;
      publish();
      await report(row);
    },
    [isCurrent, publish, report],
  );

  const declineAll = useCallback(async () => {
    await Promise.all(
      Array.from(rowStatesRef.current.keys(), (rowId) => refuse(rowId)),
    );
  }, [refuse]);
  const retryLoad = useCallback(
    (rowId: string) => {
      const row = rowStatesRef.current.get(rowId);
      if (row && !row.isProcessing && !row.isLoading && !row.isReportRetry)
        load(row);
    },
    [load],
  );
  const retryReport = useCallback(
    async (rowId: string) => {
      const row = rowStatesRef.current.get(rowId);
      if (!row || row.isProcessing || !row.isReportRetry) return;
      row.isProcessing = true;
      row.error = undefined;
      publish();
      await report(row);
    },
    [publish, report],
  );

  return useMemo(
    () => ({
      rows,
      announcement,
      allow,
      refuse,
      retryLoad,
      retryReport,
      declineAll,
    }),
    [rows, announcement, allow, refuse, retryLoad, retryReport, declineAll],
  );
};
