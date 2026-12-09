import { describe, expect, it } from 'vitest';
import type { CreateApplicationBodyDto } from '../../dto/create-application.dto';
import type { UpdateApplicationBodyDto } from '../../dto/update-application.dto';
import type { DialApplication } from '../../types/dial-application';
import {
  buildCreatedApplicationBody,
  mergeUpdatedApplicationBody,
  normalizeStoredApplication,
} from '../application-body-mapping';

describe('normalizeStoredApplication', () => {
  it('renames each snake alias of a camelCase SDK field and drops the snake key', () => {
    expect(
      normalizeStoredApplication({
        display_name: 'My App',
        display_version: '1.0.0',
        icon_url: 'files/bucket/icon.png',
        description_keywords: ['a'],
        input_attachment_types: ['image/png'],
        max_input_attachments: 3,
        created_at: 1,
      }),
    ).toEqual({
      displayName: 'My App',
      displayVersion: '1.0.0',
      iconUrl: 'files/bucket/icon.png',
      descriptionKeywords: ['a'],
      inputAttachmentTypes: ['image/png'],
      maxInputAttachments: 3,
      createdAt: 1,
    });
  });

  it('keeps the camelCase value when both spellings are present', () => {
    expect(
      normalizeStoredApplication({
        displayVersion: '2.0.0',
        display_version: '1.0.0',
      }),
    ).toEqual({ displayVersion: '2.0.0' });
  });

  it('leaves snake-only schema fields untouched', () => {
    const body = {
      application_properties: { features: { timestamp: true } },
      application_type_schema_id: 'https://schema',
      editor_url: 'https://editor',
    };

    expect(normalizeStoredApplication(body)).toEqual(body);
  });

  it('keeps the fields DIAL Core does not alias under their snake keys', () => {
    const body = {
      responses_defaults: { store: false },
      responses_endpoint: 'https://app/responses',
    };

    expect(normalizeStoredApplication(body)).toEqual(body);
  });

  it('does not mutate the stored body', () => {
    const raw = { display_version: '1.0.0' };

    normalizeStoredApplication(raw);

    expect(raw).toEqual({ display_version: '1.0.0' });
  });
});

const QUICK_APP_SCHEMA =
  'https://mydial.epam.com/custom_application_schemas/quickapps2';

describe('buildCreatedApplicationBody', () => {
  it('defaults system_prompt_supported to false and sets skills_supported for a Quick App without features', () => {
    const body: CreateApplicationBodyDto = {
      name: 'Agent',
      type: QUICK_APP_SCHEMA,
    };

    expect(buildCreatedApplicationBody(body, '1.0.0').features).toEqual({
      system_prompt_supported: false,
      skills_supported: true,
    });
  });

  it('stores explicit Quick App features without the system_prompt_supported default', () => {
    const body: CreateApplicationBodyDto = {
      name: 'Agent',
      type: QUICK_APP_SCHEMA,
      features: { timestamp: true },
    };

    expect(buildCreatedApplicationBody(body, '1.0.0').features).toEqual({
      timestamp: true,
      skills_supported: true,
    });
  });

  it('hoists the top-level fields out of applicationProperties by default', () => {
    const body: CreateApplicationBodyDto = {
      name: 'Agent',
      applicationProperties: { endpoint: 'https://app/chat', mode: 'fast' },
    };

    const dialBody = buildCreatedApplicationBody(body, '2.0.0');

    expect(dialBody).toEqual({
      displayName: 'Agent',
      displayVersion: '2.0.0',
      endpoint: 'https://app/chat',
      application_properties: { mode: 'fast' },
    });
  });

  it('keeps applicationProperties whole when preserveApplicationProperties is set', () => {
    const applicationProperties = {
      endpoint: 'https://app/chat',
      features: { timestamp: false },
    };
    const body: CreateApplicationBodyDto = {
      name: 'Agent',
      applicationProperties,
      preserveApplicationProperties: true,
    };

    const dialBody = buildCreatedApplicationBody(body, '1.0.0');

    expect(dialBody.application_properties).toEqual(applicationProperties);
    expect(dialBody).not.toHaveProperty('endpoint');
    expect(dialBody).not.toHaveProperty('features');
  });
});

describe('mergeUpdatedApplicationBody', () => {
  const stored: DialApplication = {
    displayName: 'Agent',
    displayVersion: '1.0.0',
    iconUrl: 'files/bucket/icon.png',
    application_type_schema_id: 'https://mydial.epam.com/schema',
    application_properties: { mode: 'fast' },
  };

  it('clears the stored icon when iconUrl is an empty string', () => {
    const body: UpdateApplicationBodyDto = { name: 'Agent', iconUrl: '' };

    expect(mergeUpdatedApplicationBody(stored, body)).not.toHaveProperty(
      'iconUrl',
    );
  });

  it('keeps the stored icon when iconUrl is null', () => {
    const body = {
      name: 'Agent',
      iconUrl: null,
    } as unknown as UpdateApplicationBodyDto;

    expect(mergeUpdatedApplicationBody(stored, body).iconUrl).toBe(
      'files/bucket/icon.png',
    );
  });

  it('replaces application_properties verbatim, a nested features key included', () => {
    const applicationProperties = {
      endpoint: 'https://app/chat',
      features: { timestamp: false },
    };
    const body: UpdateApplicationBodyDto = {
      name: 'Agent',
      applicationProperties,
    };

    const merged = mergeUpdatedApplicationBody(stored, body);

    expect(merged.application_properties).toEqual(applicationProperties);
    expect(merged).not.toHaveProperty('endpoint');
    expect(merged).not.toHaveProperty('features');
  });

  it('writes the Core-owned fields back unchanged when one field is updated', () => {
    const coreOwned = {
      interceptors: ['interceptor-a', 'interceptor-b'],
      forward_auth_token: true,
      app_identity: { id: 'app-identity' },
      allow_user_external_services: true,
      analytics_secured: true,
    };
    const storedWithCoreFields = {
      ...stored,
      ...coreOwned,
    } as unknown as DialApplication;
    const body: UpdateApplicationBodyDto = {
      name: 'Agent',
      description: 'Updated description',
    };

    const merged = mergeUpdatedApplicationBody(storedWithCoreFields, body);

    expect(merged).toMatchObject(coreOwned);
    expect(merged.description).toBe('Updated description');
  });

  it('re-asserts skills_supported for a Quick App', () => {
    const body: UpdateApplicationBodyDto = { name: 'Agent' };

    const merged = mergeUpdatedApplicationBody(
      {
        ...stored,
        application_type_schema_id: QUICK_APP_SCHEMA,
        features: { timestamp: true },
      } as DialApplication,
      body,
    );

    expect(merged.features).toEqual({
      timestamp: true,
      skills_supported: true,
    });
  });

  it('does not mutate the stored body', () => {
    const before = structuredClone(stored);

    mergeUpdatedApplicationBody(stored, { name: 'Renamed', iconUrl: '' });

    expect(stored).toEqual(before);
  });
});
