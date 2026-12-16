import {
  ResourceAccess,
  ReportClientChannelDtoResultEnum,
} from '@epam/ai-dial-chat-api-client';
import { act, renderHook, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  PendingSigninEventKind,
  type PendingResourceConsentEvent,
} from '../../../shared/client-channel';
import type {
  ResourceConsentStatus,
  UseResourceConsentInterruptOptions,
} from '../../models';
import {
  ResourceConsentAnnouncementKind,
  ResourceConsentRowError,
} from '../../types';
import { useResourceConsentInterrupt } from '../useResourceConsentInterrupt';

const application = 'applications/b/app';
const event = (
  id = `${application}/question`,
  askingAppId = application,
): PendingResourceConsentEvent => ({
  kind: PendingSigninEventKind.ResourceConsent,
  id,
  askingAppId,
  application: askingAppId,
});
const status: ResourceConsentStatus = {
  adminConsented: true,
  entries: [{ url: '*', access: [ResourceAccess.Read] }],
};
const makeOptions = (
  overrides: Partial<UseResourceConsentInterruptOptions> = {},
): UseResourceConsentInterruptOptions => ({
  pendingEvents: [event()],
  channelId: 'channel',
  getConsent: vi.fn().mockResolvedValue(status),
  grantConsent: vi.fn().mockResolvedValue(undefined),
  reportEvent: vi.fn().mockResolvedValue(undefined),
  getApplicationName: () => 'Application',
  ...overrides,
});
const apiError = (code: number) => ({
  response: new Response('{}', { status: code }),
});

describe('useResourceConsentInterrupt', () => {
  it('denies a foreign application without loading or granting its consent', async () => {
    const foreignEvent = { ...event(), application: 'applications/b/other' };
    const options = makeOptions({ pendingEvents: [foreignEvent] });
    const { result, rerender } = renderHook(() =>
      useResourceConsentInterrupt(options),
    );
    await waitFor(() =>
      expect(options.reportEvent).toHaveBeenCalledWith(
        foreignEvent.id,
        ReportClientChannelDtoResultEnum.Denied,
        'channel',
      ),
    );
    rerender();
    expect(result.current.rows).toEqual([]);
    expect(options.getConsent).not.toHaveBeenCalled();
    expect(options.grantConsent).not.toHaveBeenCalled();
    expect(options.reportEvent).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])(
    'never merges a foreign target with a valid question (foreign first: %s)',
    async (isForeignFirst) => {
      const validEvent = event();
      const foreignEvent = {
        ...event(`${application}/foreign`),
        application: 'applications/b/other',
      };
      const options = makeOptions({
        pendingEvents: isForeignFirst
          ? [foreignEvent, validEvent]
          : [validEvent, foreignEvent],
      });
      const { result } = renderHook(() => useResourceConsentInterrupt(options));
      await waitFor(() =>
        expect(result.current.rows[0]?.isLoading).toBe(false),
      );
      expect(result.current.rows[0].eventIds).toEqual([validEvent.id]);
      expect(options.getConsent).toHaveBeenCalledWith(
        application,
        expect.any(AbortSignal),
      );
      await act(async () => result.current.allow(application));
      expect(options.grantConsent).toHaveBeenCalledWith(application, [
        ResourceAccess.Read,
      ]);
      expect(options.grantConsent).toHaveBeenCalledTimes(1);
      expect(options.reportEvent).toHaveBeenCalledWith(
        foreignEvent.id,
        ReportClientChannelDtoResultEnum.Denied,
        'channel',
      );
      expect(options.reportEvent).toHaveBeenCalledWith(
        validEvent.id,
        ReportClientChannelDtoResultEnum.Success,
        'channel',
      );
    },
  );

  it('reloads cancelled access details after a StrictMode remount', async () => {
    const options = makeOptions();
    const { result } = renderHook(() => useResourceConsentInterrupt(options), {
      wrapper: StrictMode,
    });
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    expect(result.current.rows[0].access).toEqual([ResourceAccess.Read]);
    expect(options.getConsent).toHaveBeenCalledTimes(2);
  });

  it('never changes a granted decision while its report is awaiting retry', async () => {
    const options = makeOptions({
      reportEvent: vi.fn().mockRejectedValue(new Error('offline')),
    });
    const { result } = renderHook(() => useResourceConsentInterrupt(options));
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    await act(async () => result.current.allow(application));
    await act(async () => result.current.declineAll());
    await act(async () => result.current.refuse(application));
    expect(options.reportEvent).toHaveBeenCalledTimes(1);
    expect(result.current.rows[0].isReportRetry).toBe(true);
  });
  it('merges questions and loads only once for the application', async () => {
    const options = makeOptions();
    const { result, rerender } = renderHook(
      (props) => useResourceConsentInterrupt(props),
      { initialProps: options },
    );
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    rerender({
      ...options,
      pendingEvents: [event(), event(`${application}/second`)],
    });
    expect(result.current.rows).toHaveLength(1);
    expect(result.current.rows[0].eventIds).toEqual([
      event().id,
      `${application}/second`,
    ]);
    expect(options.getConsent).toHaveBeenCalledTimes(1);
    expect(result.current.rows[0].access).toEqual([ResourceAccess.Read]);
    expect(result.current.rows[0].isAdminConsented).toBe(true);
  });

  it('grants the star access before reporting every merged id', async () => {
    const order: string[] = [];
    const options = makeOptions({
      pendingEvents: [event(), event(`${application}/second`)],
      grantConsent: vi.fn(async () => {
        order.push('grant');
      }),
      reportEvent: vi.fn(async () => {
        order.push('report');
      }),
    });
    const { result } = renderHook(() => useResourceConsentInterrupt(options));
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    await act(async () => result.current.allow(application));
    expect(order).toEqual(['grant', 'report', 'report']);
    expect(options.grantConsent).toHaveBeenCalledWith(application, [
      ResourceAccess.Read,
    ]);
    expect(options.reportEvent).toHaveBeenCalledWith(
      event().id,
      ReportClientChannelDtoResultEnum.Success,
      'channel',
    );
    expect(result.current.rows).toEqual([]);
    expect(result.current.announcement).toEqual({
      kind: ResourceConsentAnnouncementKind.Allowed,
      name: 'Application',
    });
  });

  it('falls back to read/write without a star entry', async () => {
    const options = makeOptions({
      getConsent: vi.fn().mockResolvedValue({
        adminConsented: false,
        entries: [{ url: 'files/b/file', access: [ResourceAccess.Read] }],
      }),
    });
    const { result } = renderHook(() => useResourceConsentInterrupt(options));
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    await act(async () => result.current.allow(application));
    expect(options.grantConsent).toHaveBeenCalledWith(application, [
      ResourceAccess.Read,
      ResourceAccess.Write,
    ]);
  });

  it('denies a failed grant and announces the failure', async () => {
    const options = makeOptions({
      grantConsent: vi.fn().mockRejectedValue(new Error('grant failed')),
    });
    const { result } = renderHook(() => useResourceConsentInterrupt(options));
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    await act(async () => result.current.allow(application));
    expect(options.reportEvent).toHaveBeenCalledWith(
      event().id,
      ReportClientChannelDtoResultEnum.Denied,
      'channel',
    );
    expect(result.current.rows).toEqual([]);
    expect(result.current.announcement?.kind).toBe(
      ResourceConsentAnnouncementKind.GrantFailed,
    );
  });

  it.each([new Error('offline'), apiError(408), apiError(429), apiError(503)])(
    'retries only a failed report after a successful grant',
    async (error) => {
      const reportEvent = vi
        .fn()
        .mockRejectedValueOnce(error)
        .mockResolvedValue(undefined);
      const options = makeOptions({ reportEvent });
      const { result } = renderHook(() => useResourceConsentInterrupt(options));
      await waitFor(() =>
        expect(result.current.rows[0]?.isLoading).toBe(false),
      );
      await act(async () => result.current.allow(application));
      expect(result.current.rows[0].isReportRetry).toBe(true);
      expect(result.current.rows[0].error).toBe(
        ResourceConsentRowError.ReportFailed,
      );
      await act(async () => result.current.retryReport(application));
      expect(options.grantConsent).toHaveBeenCalledTimes(1);
      expect(reportEvent).toHaveBeenCalledTimes(2);
      expect(reportEvent).toHaveBeenLastCalledWith(
        event().id,
        ReportClientChannelDtoResultEnum.Success,
        'channel',
      );
      expect(result.current.rows).toEqual([]);
    },
  );

  it.each([400, 401, 403, 404, 409])(
    'removes a report answering %s as expired',
    async (code) => {
      const options = makeOptions({
        reportEvent: vi.fn().mockRejectedValue(apiError(code)),
      });
      const { result } = renderHook(() => useResourceConsentInterrupt(options));
      await waitFor(() =>
        expect(result.current.rows[0]?.isLoading).toBe(false),
      );
      await act(async () => result.current.allow(application));
      expect(result.current.rows).toEqual([]);
      expect(result.current.announcement?.kind).toBe(
        ResourceConsentAnnouncementKind.Expired,
      );
    },
  );

  it('retries a refused decision without granting consent', async () => {
    const options = makeOptions({
      reportEvent: vi
        .fn()
        .mockRejectedValueOnce(apiError(502))
        .mockResolvedValue(undefined),
    });
    const { result } = renderHook(() => useResourceConsentInterrupt(options));
    await act(async () => result.current.refuse(application));
    expect(options.reportEvent).toHaveBeenCalledWith(
      event().id,
      ReportClientChannelDtoResultEnum.Denied,
      'channel',
    );
    expect(result.current.rows[0].isReportRetry).toBe(true);
    await act(async () => result.current.retryReport(application));
    expect(options.reportEvent).toHaveBeenCalledTimes(2);
    expect(options.grantConsent).not.toHaveBeenCalled();
    expect(result.current.announcement?.kind).toBe(
      ResourceConsentAnnouncementKind.Refused,
    );
  });

  it('shows a new question immediately after refusal and allows a new decision', async () => {
    const options = makeOptions();
    const { result, rerender } = renderHook(
      (pendingEvents: PendingResourceConsentEvent[]) =>
        useResourceConsentInterrupt({ ...options, pendingEvents }),
      { initialProps: [event()] },
    );
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    await act(async () => result.current.refuse(application));
    expect(result.current.rows).toEqual([]);
    expect(options.grantConsent).not.toHaveBeenCalled();

    const nextEvent = event(`${application}/next-question`);
    rerender([event(), nextEvent]);
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    expect(result.current.rows[0].eventIds).toEqual([nextEvent.id]);
    await act(async () => result.current.allow(application));
    expect(options.reportEvent).toHaveBeenNthCalledWith(
      1,
      event().id,
      ReportClientChannelDtoResultEnum.Denied,
      'channel',
    );
    expect(options.reportEvent).toHaveBeenNthCalledWith(
      2,
      nextEvent.id,
      ReportClientChannelDtoResultEnum.Success,
      'channel',
    );
    expect(options.grantConsent).toHaveBeenCalledTimes(1);
    expect(result.current.rows).toEqual([]);
  });

  it.each(['allow', 'refuse'] as const)(
    'keeps a question arriving during a denial undecided until a fresh %s decision',
    async (decision) => {
      let finishReport: () => void = () => undefined;
      const reportEvent = vi.fn().mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finishReport = resolve;
          }),
      );
      const options = makeOptions({ reportEvent });
      const { result, rerender } = renderHook(
        (props) => useResourceConsentInterrupt(props),
        { initialProps: options },
      );
      await waitFor(() =>
        expect(result.current.rows[0]?.isLoading).toBe(false),
      );
      let action: Promise<void> | undefined;
      act(() => {
        action = result.current.refuse(application);
      });
      const nextEvent = event(`${application}/next-question`);
      rerender({ ...options, pendingEvents: [event(), nextEvent, nextEvent] });
      expect(result.current.rows[0].eventIds).toEqual([event().id]);
      await act(async () => {
        finishReport();
        await action;
      });
      await waitFor(() =>
        expect(result.current.rows[0]?.isLoading).toBe(false),
      );
      expect(reportEvent).toHaveBeenCalledTimes(1);
      expect(result.current.rows[0].eventIds).toEqual([nextEvent.id]);
      expect(result.current.rows[0].isReportRetry).toBe(false);
      expect(options.getConsent).toHaveBeenCalledTimes(2);
      await act(async () => result.current[decision](application));
      expect(reportEvent).toHaveBeenNthCalledWith(
        2,
        nextEvent.id,
        decision === 'allow'
          ? ReportClientChannelDtoResultEnum.Success
          : ReportClientChannelDtoResultEnum.Denied,
        'channel',
      );
      expect(result.current.rows).toEqual([]);
    },
  );

  it('retries only the declined ids and then shows later questions for a fresh decision', async () => {
    const reportEvent = vi
      .fn()
      .mockRejectedValueOnce(apiError(503))
      .mockResolvedValue(undefined);
    const secondEvent = event(`${application}/second-question`);
    const options = makeOptions({
      reportEvent,
      pendingEvents: [event(), secondEvent],
    });
    const { result, rerender } = renderHook(
      (props) => useResourceConsentInterrupt(props),
      { initialProps: options },
    );
    await act(async () => result.current.refuse(application));
    expect(result.current.rows[0].eventIds).toEqual([event().id]);
    expect(result.current.rows[0].isReportRetry).toBe(true);
    const nextEvent = event(`${application}/next-question`);
    rerender({
      ...options,
      pendingEvents: [event(), secondEvent, nextEvent, nextEvent],
    });
    expect(result.current.rows[0].eventIds).toEqual([event().id]);
    await act(async () => result.current.retryReport(application));
    expect(reportEvent).toHaveBeenCalledTimes(3);
    expect(reportEvent).toHaveBeenLastCalledWith(
      event().id,
      ReportClientChannelDtoResultEnum.Denied,
      'channel',
    );
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    expect(result.current.rows[0].eventIds).toEqual([nextEvent.id]);
    expect(result.current.rows[0].isReportRetry).toBe(false);
    expect(result.current.rows[0].error).toBeUndefined();
    expect(options.grantConsent).not.toHaveBeenCalled();
    await act(async () => result.current.allow(application));
    expect(options.grantConsent).toHaveBeenCalledTimes(1);
    expect(reportEvent).toHaveBeenNthCalledWith(
      4,
      nextEvent.id,
      ReportClientChannelDtoResultEnum.Success,
      'channel',
    );
    expect(result.current.rows).toEqual([]);
  });

  it('does not reopen a later question removed before the denial finishes', async () => {
    let finishReport: () => void = () => undefined;
    const reportEvent = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishReport = resolve;
        }),
    );
    const options = makeOptions({ reportEvent });
    const { result, rerender } = renderHook(
      (props) => useResourceConsentInterrupt(props),
      { initialProps: options },
    );
    let action: Promise<void> | undefined;
    act(() => {
      action = result.current.refuse(application);
    });
    rerender({
      ...options,
      pendingEvents: [event(), event(`${application}/next-question`)],
    });
    rerender(options);
    await act(async () => {
      finishReport();
      await action;
    });
    expect(reportEvent).toHaveBeenCalledTimes(1);
    expect(options.getConsent).toHaveBeenCalledTimes(1);
    expect(result.current.rows).toEqual([]);
  });

  it('reloads failed consent details without granting', async () => {
    const getConsent = vi
      .fn()
      .mockRejectedValueOnce(new Error('read failed'))
      .mockResolvedValue(status);
    const options = makeOptions({ getConsent });
    const { result } = renderHook(() => useResourceConsentInterrupt(options));
    await waitFor(() =>
      expect(result.current.rows[0]?.loadError).toBe(
        ResourceConsentRowError.LoadFailed,
      ),
    );
    await act(async () => result.current.allow(application));
    expect(options.grantConsent).not.toHaveBeenCalled();
    act(() => result.current.retryLoad(application));
    await waitFor(() =>
      expect(result.current.rows[0]?.loadError).toBeUndefined(),
    );
    expect(getConsent).toHaveBeenCalledTimes(2);
  });

  it('aborts a read on unmount and ignores its late result', async () => {
    let signal: AbortSignal | undefined;
    let finish: (value: ResourceConsentStatus) => void = () => undefined;
    const options = makeOptions({
      getConsent: vi.fn((_, requestSignal) => {
        signal = requestSignal;
        return new Promise<ResourceConsentStatus>((resolve) => {
          finish = resolve;
        });
      }),
    });
    const { unmount } = renderHook(() => useResourceConsentInterrupt(options));
    unmount();
    expect(signal?.aborted).toBe(true);
    await act(async () => finish(status));
    expect(options.grantConsent).not.toHaveBeenCalled();
  });

  it('denies every idle row on skip all', async () => {
    const options = makeOptions({
      pendingEvents: [event(), event('other/question', 'other')],
    });
    const { result } = renderHook(() => useResourceConsentInterrupt(options));
    await act(async () => result.current.declineAll());
    expect(options.reportEvent).toHaveBeenCalledTimes(2);
    expect(options.reportEvent).toHaveBeenCalledWith(
      'other/question',
      ReportClientChannelDtoResultEnum.Denied,
      'channel',
    );
    expect(result.current.rows).toEqual([]);
  });

  it('handles a reused id after its previous request leaves the same channel', async () => {
    const options = makeOptions();
    const { result, rerender } = renderHook(
      (props) => useResourceConsentInterrupt(props),
      { initialProps: options },
    );
    await act(async () => result.current.declineAll());
    expect(result.current.rows).toEqual([]);
    rerender({ ...options, pendingEvents: [] });
    rerender({ ...options, pendingEvents: [event()] });
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    expect(result.current.rows[0].eventIds).toEqual([event().id]);
    expect(options.getConsent).toHaveBeenCalledTimes(2);
    await act(async () => result.current.allow(application));
    expect(options.reportEvent).toHaveBeenCalledTimes(2);
    expect(options.reportEvent).toHaveBeenLastCalledWith(
      event().id,
      ReportClientChannelDtoResultEnum.Success,
      'channel',
    );
    expect(result.current.rows).toEqual([]);
  });

  it('suppresses resolved replays while their request remains pending', async () => {
    const options = makeOptions();
    const { result, rerender } = renderHook(
      (props) => useResourceConsentInterrupt(props),
      { initialProps: options },
    );
    await act(async () => result.current.declineAll());
    rerender({ ...options, pendingEvents: [event(), event()] });
    expect(result.current.rows).toEqual([]);
    expect(options.getConsent).toHaveBeenCalledTimes(1);
    expect(options.reportEvent).toHaveBeenCalledTimes(1);
  });

  it('does not retain an id when its request leaves before the report finishes', async () => {
    let finish: () => void = () => undefined;
    const reportEvent = vi.fn().mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const options = makeOptions({ reportEvent });
    const { result, rerender } = renderHook(
      (props) => useResourceConsentInterrupt(props),
      { initialProps: options },
    );
    let action: Promise<void> | undefined;
    act(() => {
      action = result.current.declineAll();
    });
    rerender({ ...options, pendingEvents: [] });
    await act(async () => {
      finish();
      await action;
    });
    expect(result.current.rows).toEqual([]);
    rerender({ ...options, pendingEvents: [event()] });
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    await act(async () => result.current.declineAll());
    expect(reportEvent).toHaveBeenCalledTimes(2);
    expect(result.current.rows).toEqual([]);
  });

  it('does not report a grant finishing on a replacement channel', async () => {
    let finish: () => void = () => undefined;
    const options = makeOptions({
      grantConsent: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      ),
    });
    const { result, rerender } = renderHook(
      (props) => useResourceConsentInterrupt(props),
      { initialProps: options },
    );
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    let action: Promise<void> | undefined;
    act(() => {
      action = result.current.allow(application);
    });
    rerender({ ...options, channelId: 'replacement' });
    await act(async () => {
      finish();
      await action;
    });
    expect(options.reportEvent).not.toHaveBeenCalled();
    expect(result.current.rows).toHaveLength(1);
  });

  it('merges a question arriving while the grant is running', async () => {
    let finish: () => void = () => undefined;
    const options = makeOptions({
      grantConsent: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      ),
    });
    const { result, rerender } = renderHook(
      (props) => useResourceConsentInterrupt(props),
      { initialProps: options },
    );
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    let action: Promise<void> | undefined;
    act(() => {
      action = result.current.allow(application);
    });
    rerender({
      ...options,
      pendingEvents: [event(), event(`${application}/second`)],
    });
    await act(async () => {
      finish();
      await action;
    });
    expect(options.grantConsent).toHaveBeenCalledTimes(1);
    expect(options.reportEvent).toHaveBeenCalledTimes(2);
  });

  it('retries only failed ids when a grouped report partially succeeds', async () => {
    const reportEvent = vi
      .fn()
      .mockRejectedValueOnce(apiError(503))
      .mockResolvedValue(undefined);
    const options = makeOptions({
      reportEvent,
      pendingEvents: [event(), event(`${application}/second`)],
    });
    const { result } = renderHook(() => useResourceConsentInterrupt(options));
    await waitFor(() => expect(result.current.rows[0]?.isLoading).toBe(false));
    await act(async () => result.current.allow(application));
    expect(result.current.rows[0].eventIds).toEqual([event().id]);
    await act(async () => result.current.retryReport(application));
    expect(reportEvent).toHaveBeenCalledTimes(3);
    expect(reportEvent).toHaveBeenLastCalledWith(
      event().id,
      ReportClientChannelDtoResultEnum.Success,
      'channel',
    );
  });
});
