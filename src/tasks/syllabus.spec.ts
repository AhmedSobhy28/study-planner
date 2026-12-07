import { parseSyllabus } from './syllabus';

const TODAY = '2026-12-07';

describe('parseSyllabus', () => {
  it('reads one task per line with minutes and a subject', () => {
    const { rows } = parseSyllabus(
      ['Computer Networks: Subnetting practice 45 min', 'Operating Systems: Round robin scheduling 1h'].join('\n'),
      ['Computer Networks', 'Operating Systems'],
      TODAY,
    );

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      subject: 'Computer Networks',
      title: 'Subnetting practice',
      estimatedMinutes: 45,
      deadline: null,
      assumedMinutes: false,
    });
    expect(rows[1]).toMatchObject({ subject: 'Operating Systems', estimatedMinutes: 60 });
  });

  it('uses a bracketed subject', () => {
    const { rows } = parseSyllabus('[Data Structures] Graph traversal, 30 mins', [], TODAY);
    expect(rows[0]).toMatchObject({ subject: 'Data Structures', title: 'Graph traversal', estimatedMinutes: 30 });
  });

  it('reads a subject that is followed by a dash', () => {
    const { rows } = parseSyllabus('Data Structures - Heaps and priority queues 40m', ['Data Structures'], TODAY);
    expect(rows[0]).toMatchObject({ subject: 'Data Structures', title: 'Heaps and priority queues', estimatedMinutes: 40 });
  });

  it('keeps the title clean when no subject is named', () => {
    const { rows } = parseSyllabus('Read chapter 3 and take notes', [], TODAY);
    expect(rows[0]).toMatchObject({ subject: null, title: 'Read chapter 3 and take notes', estimatedMinutes: 30, assumedMinutes: true });
  });

  it('reads an ISO deadline', () => {
    const { rows } = parseSyllabus('VLAN lab 60 min due 2026-12-20', [], TODAY);
    expect(rows[0]).toMatchObject({ deadline: '2026-12-20', estimatedMinutes: 60, title: 'VLAN lab' });
  });

  it('reads a day/month deadline in the current year', () => {
    const { rows } = parseSyllabus('ACL rules 45m due 20/12', [], TODAY);
    expect(rows[0].deadline).toBe('2026-12-20');
  });

  it('reads a day/month/year deadline', () => {
    const { rows } = parseSyllabus('NAT exercises 30 min due 5/1/27', [], TODAY);
    expect(rows[0].deadline).toBe('2027-01-05');
  });

  it('treats a trailing colon line as a heading and reports it', () => {
    const { rows, skipped } = parseSyllabus(['Week 3: Networking', 'STP and port states 30m'].join('\n'), [], TODAY);
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe('STP and port states');
    expect(skipped).toEqual(['Week 3: Networking']);
  });

  it('drops duplicate lines and reports them', () => {
    const { rows, skipped } = parseSyllabus(['Heaps 40m', 'Heaps 40m'].join('\n'), [], TODAY);
    expect(rows).toHaveLength(1);
    expect(skipped).toHaveLength(1);
  });

  it('ignores blank lines without reporting them', () => {
    const { rows, skipped } = parseSyllabus('\n\nHeaps 40m\n\n', [], TODAY);
    expect(rows).toHaveLength(1);
    expect(skipped).toEqual([]);
  });

  it('clamps silly minute counts', () => {
    const { rows } = parseSyllabus(['Marathon revision 9999 min', 'Quick check 1m'].join('\n'), [], TODAY);
    expect(rows[0].estimatedMinutes).toBe(600);
    expect(rows[1].estimatedMinutes).toBe(5);
  });

  it('does not invent a subject from a sentence with a colon', () => {
    const { rows } = parseSyllabus('Read chapter 3: the whole thing 45m', [], TODAY);
    expect(rows[0].subject).toBeNull();
  });

  it('returns nothing for empty text', () => {
    expect(parseSyllabus('   \n  \n', [], TODAY)).toEqual({ rows: [], skipped: [] });
  });
});
