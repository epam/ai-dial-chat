import DOMPurify from 'dompurify';
import { describe, expect, it } from 'vitest';
import {
  sanitizeAnnouncementHtml,
  sanitizeAnnouncementMessageHtml,
} from '../announcement-message';
import { sanitizeFooterHtml } from '../footer-message';

const NEW_TAB_LINK = '<a href="https://x.test" target="_blank">x</a>';
const HARDENED_LINK =
  '<a href="https://x.test" target="_blank" rel="noopener noreferrer">x</a>';

describe.each([
  ['sanitizeAnnouncementHtml', sanitizeAnnouncementHtml],
  ['sanitizeAnnouncementMessageHtml', sanitizeAnnouncementMessageHtml],
])('%s', (_name, sanitize) => {
  it('hardens a link that opens in a new tab', () => {
    expect(sanitize(NEW_TAB_LINK)).toBe(HARDENED_LINK);
  });

  it('replaces the rel an operator supplied on a new-tab link', () => {
    expect(
      sanitize('<a href="https://x.test" target="_blank" rel="opener">x</a>'),
    ).toBe(HARDENED_LINK);
  });

  it('leaves a link that stays in the tab without a rel', () => {
    expect(sanitize('<a href="https://x.test">x</a>')).toBe(
      '<a href="https://x.test">x</a>',
    );
  });

  it('strips scripts and event handlers', () => {
    expect(
      sanitize('<strong onclick="alert(1)">hi</strong><script>x</script>'),
    ).toBe('<strong>hi</strong>');
  });
});

describe('sanitizeAnnouncementHtml', () => {
  it('drops the block markup only the legacy message allows', () => {
    expect(sanitizeAnnouncementHtml('<p>one</p><u>two</u>')).toBe('onetwo');
  });
});

describe('sanitizeAnnouncementMessageHtml', () => {
  it('keeps paragraphs and underline for the legacy message', () => {
    expect(sanitizeAnnouncementMessageHtml('<p>one</p><u>two</u>')).toBe(
      '<p>one</p><u>two</u>',
    );
  });
});

describe('sanitizeFooterHtml', () => {
  it('keeps the rel the server set on a new-tab link', () => {
    expect(sanitizeFooterHtml(HARDENED_LINK)).toBe(HARDENED_LINK);
  });
});

describe('the shared DOMPurify instance', () => {
  /* Fails until the announcement hook moves to a private instance (slice 2). */
  it.fails('is not hooked by the announcement sanitizers', () => {
    sanitizeAnnouncementHtml(NEW_TAB_LINK);
    sanitizeAnnouncementMessageHtml(NEW_TAB_LINK);

    expect(DOMPurify.sanitize(NEW_TAB_LINK, { ADD_ATTR: ['target'] })).toBe(
      NEW_TAB_LINK,
    );
  });
});
