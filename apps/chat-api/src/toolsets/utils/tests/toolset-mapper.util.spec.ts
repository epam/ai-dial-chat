import { describe, expect, it } from 'vitest';
import {
  ToolsetAuthType,
  ToolsetTransport,
  type ToolsetBodyDto,
} from '../../dto/toolset-body.dto';
import { toDialToolsetBody } from '../toolset-mapper.util';

const body: ToolsetBodyDto = {
  name: 'My toolset',
  endpoint: 'https://my-toolset.example.com/mcp',
  transport: ToolsetTransport.Http,
  authSettings: { authenticationType: ToolsetAuthType.None },
};

describe('toDialToolsetBody', () => {
  it('carries no forward_auth_token or analytics_secured', () => {
    const dialBody = toDialToolsetBody(body, '1.0.0', {
      authentication_type: 'NONE',
    });

    expect(dialBody).not.toHaveProperty('forward_auth_token');
    expect(dialBody).not.toHaveProperty('forwardAuthToken');
    expect(dialBody).not.toHaveProperty('analytics_secured');
  });
});
