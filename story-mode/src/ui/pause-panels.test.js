// @vitest-environment jsdom
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { showBugReportsSheet, buildBugReportExport } from './pause-panels.js';

function sampleReports() {
  return [
    {
      text: 'Watering can vanished after the market cutscene.',
      chapter: 2,
      phase: 'PLANT',
      season: 'spring',
      zone: 'village',
      viewport: { width: 390, height: 844, dpr: 3, hasTouch: true },
      synced: true,
      issueNumber: 51,
      issueUrl: 'https://github.com/DaveHomeAssist/garden-os/issues/51',
      timestamp: '2026-08-20T10:00:00.000Z',
    },
    {
      text: 'Score chip overlapped the pause button on a narrow phone.',
      chapter: 3,
      phase: 'GROW',
      season: 'summer',
      timestamp: '2026-08-21T18:30:00.000Z',
    },
  ];
}

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  localStorage.clear();
});

function getRoot() {
  return document.getElementById('root');
}

describe('showBugReportsSheet', () => {
  it('renders the empty state without an export button', () => {
    const sheet = showBugReportsSheet(getRoot(), []);
    expect(sheet.textContent).toContain('No bug reports saved yet');
    expect(sheet.querySelector('[data-export-bugs]')).toBeNull();
    expect(sheet.querySelector('[data-copy-bugs]')).toBeNull();
    expect(sheet.querySelector('[data-clear-bugs]')).toBeNull();
  });

  it('renders saved reports with export, copy, clear buttons, and GitHub/Local badges', () => {
    const sheet = showBugReportsSheet(getRoot(), sampleReports());
    const cards = sheet.querySelectorAll('.read-only-sheet__card--bug');
    expect(cards.length).toBe(2);
    expect(sheet.querySelector('[data-export-bugs]')).not.toBeNull();
    expect(sheet.querySelector('[data-copy-bugs]')).not.toBeNull();
    expect(sheet.querySelector('[data-clear-bugs]')).not.toBeNull();

    const link = cards[0].querySelector('a.read-only-sheet__chip--link');
    expect(link).not.toBeNull();
    expect(link.textContent).toBe('GitHub #51');
    expect(link.getAttribute('href')).toBe('https://github.com/DaveHomeAssist/garden-os/issues/51');
    expect(cards[0].textContent).toContain('Zone: village');
    expect(cards[0].textContent).toContain('390×844');
    expect(cards[1].textContent).toContain('Local only');
  });

  it('export click downloads every report as one JSON file', () => {
    const created = [];
    URL.createObjectURL = vi.fn((blob) => {
      created.push(blob);
      return 'blob:bug-reports';
    });
    URL.revokeObjectURL = vi.fn();
    const clicked = [];
    const originalClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      clicked.push({ href: this.href, download: this.download });
    };

    try {
      const reports = sampleReports();
      const sheet = showBugReportsSheet(getRoot(), reports);
      sheet.querySelector('[data-export-bugs]').click();

      expect(created.length).toBe(1);
      expect(clicked.length).toBe(1);
      expect(clicked[0].download).toMatch(/^garden-os-bug-reports-\d{4}-\d{2}-\d{2}\.json$/);
    } finally {
      HTMLAnchorElement.prototype.click = originalClick;
    }
  });

  it('copies JSON to clipboard when Copy Reports is clicked', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const showToast = vi.fn();
    const sheet = showBugReportsSheet(getRoot(), sampleReports(), { showToast });
    sheet.querySelector('[data-copy-bugs]').click();

    await vi.waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(showToast).toHaveBeenCalledWith('Copied bug reports JSON to clipboard.', 2800);
    });
    const copied = JSON.parse(writeText.mock.calls[0][0]);
    expect(copied.reportCount).toBe(2);
  });

  it('clears local reports only after confirmation', () => {
    const onClear = vi.fn();
    const sheet = showBugReportsSheet(getRoot(), sampleReports(), {
      onClear,
      confirmClear: () => false,
    });
    sheet.querySelector('[data-clear-bugs]').click();
    expect(onClear).not.toHaveBeenCalled();

    const sheet2 = showBugReportsSheet(getRoot(), sampleReports(), {
      onClear,
      confirmClear: () => true,
    });
    sheet2.querySelector('[data-clear-bugs]').click();
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(getRoot().textContent).toContain('No bug reports saved yet');
  });
});

describe('buildBugReportExport', () => {
  it('wraps all reports with tool, kind, and count metadata', () => {
    const reports = sampleReports();
    const now = new Date('2026-08-26T12:00:00.000Z');
    const payload = buildBugReportExport(reports, now);
    expect(payload.tool).toBe('garden-os-story-mode');
    expect(payload.kind).toBe('bug-reports');
    expect(payload.exportedAt).toBe('2026-08-26T12:00:00.000Z');
    expect(payload.reportCount).toBe(2);
    expect(payload.reports).toEqual(reports);
  });
});
