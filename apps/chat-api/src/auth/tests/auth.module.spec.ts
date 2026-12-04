import { MODULE_METADATA } from '@nestjs/common/constants';
import { describe, expect, it } from 'vitest';
import { AuthModule } from '../auth.module';
import { AuthCallbackService } from '../callback/auth-callback.service';
import { AuthLogoutService } from '../logout/auth-logout.service';

describe('AuthModule', () => {
  const metadata = (key: string): unknown[] =>
    (Reflect.getMetadata(key, AuthModule) as unknown[] | undefined) ?? [];

  it('provides the auth flow services without exporting them', () => {
    const providers = metadata(MODULE_METADATA.PROVIDERS);
    const exported = metadata(MODULE_METADATA.EXPORTS);

    for (const service of [AuthCallbackService, AuthLogoutService]) {
      expect(providers).toContain(service);
      expect(exported).not.toContain(service);
    }
  });
});
