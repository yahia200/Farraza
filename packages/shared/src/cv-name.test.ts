import { describe, expect, it } from 'vitest';
import type { CvLayout } from './cv-layout.js';
import { emailMatchRatio, findName, nameCandidates } from './cv-name.js';

// All text below is invented. These tests pin the gate and the measured features, not the weights
// in `scoreNameFeatures`, so they stay true when those are tuned.

describe('emailMatchRatio', () => {
  it('matches the words of a first.last address', () => {
    expect(emailMatchRatio(['Sara', 'Hassan'], 'sara.hassan@example.com')).toBe(1);
  });

  it('matches an initial plus surname address by the surname', () => {
    expect(emailMatchRatio(['Sara', 'Hassan'], 'shassan@example.com')).toBe(0.5);
  });

  it('gives 0 for a job title and an unrelated address', () => {
    expect(emailMatchRatio(['Software', 'Engineer'], 'sara.hassan@example.com')).toBe(0);
  });

  it('ignores accents and case', () => {
    expect(emailMatchRatio(['José', 'Álvarez'], 'jose.alvarez@example.com')).toBe(1);
  });

  it('is null (no information) without an email, for short words and for non-Latin names', () => {
    expect(emailMatchRatio(['Sara', 'Hassan'], undefined)).toBeNull();
    expect(emailMatchRatio(['Al', 'Li'], 'al.li@example.com')).toBeNull();
    expect(emailMatchRatio(['أحمد', 'محمد'], 'ahmed@example.com')).toBeNull();
  });
});

describe('nameCandidates', () => {
  it('keeps only lines that pass the gate, in CV order, with their position among non-blank lines', () => {
    const candidates = nameCandidates(
      ['Curriculum Vitae', '', 'Software Engineer', 'sara@example.com', 'Sara Hassan', 'I am a developer who builds things'],
      'sara@example.com',
    );
    expect(candidates.map((c) => [c.text, c.features.position])).toEqual([
      ['Software Engineer', 1],
      ['Sara Hassan', 3],
    ]);
  });

  it('flags job-title and institution words and all-capital lines', () => {
    const [role, caps, plain] = nameCandidates(['Software Engineer', 'SARA HASSAN', 'Sara Hassan'], undefined);
    expect(role?.features.roleWord).toBe(true);
    expect(caps?.features).toMatchObject({ allCaps: true, roleWord: false });
    expect(plain?.features.allCaps).toBe(false);
  });

  it('has no layout features without a layout', () => {
    const [candidate] = nameCandidates(['Sara Hassan'], undefined);
    expect(candidate?.features).toMatchObject({ relativeSize: null, bold: null, emailMatch: null });
  });

  it('reads size and bold from the layout line with the same text, relative to the biggest candidate', () => {
    const layout: CvLayout = {
      lines: [
        { text: 'Sara   Hassan', fontSize: 24, bold: true },
        { text: 'Software Engineer', fontSize: 12, bold: false },
      ],
    };
    const [name, role] = nameCandidates(['Sara Hassan', 'Software Engineer'], undefined, layout);
    expect(name?.features).toMatchObject({ relativeSize: 1, bold: true });
    expect(role?.features).toMatchObject({ relativeSize: 0.5, bold: false });
  });

  it('gives a line the layout does not know no layout features, and never adds a candidate from it', () => {
    const layout: CvLayout = { lines: [{ text: 'Someone Else', fontSize: 30, bold: true }] };
    const candidates = nameCandidates(['Sara Hassan'], undefined, layout);
    expect(candidates.map((c) => c.text)).toEqual(['Sara Hassan']);
    expect(candidates[0]?.features).toMatchObject({ relativeSize: null, bold: null });
  });

  it('only scans the first 150 lines, blank ones included', () => {
    const lines = [...Array.from({ length: 150 }, () => ''), 'Sara Hassan'];
    expect(nameCandidates(lines, undefined)).toEqual([]);
  });
});

describe('findName', () => {
  it('returns undefined when no line passes the gate', () => {
    expect(findName(['Resume', 'one'], undefined)).toBeUndefined();
  });

  it('returns a candidate that passed the gate', () => {
    expect(findName(['Curriculum Vitae', 'Laila Nabil'], 'laila@example.com')).toBe('Laila Nabil');
  });
});

describe('findName ranking', () => {
  it('takes the first candidate when nothing else tells them apart', () => {
    expect(findName(['Omar Khaled', 'Cairo Egypt'], undefined)).toBe('Omar Khaled');
  });

  it('prefers the name over a job title above it', () => {
    expect(findName(['Software Engineer', 'Sara Hassan'], undefined)).toBe('Sara Hassan');
    expect(findName(['Cairo University', 'Sara Hassan'], 'sara.hassan@example.com')).toBe('Sara Hassan');
  });

  it('uses the email to pick between two plausible lines', () => {
    expect(findName(['Full Stack', 'Sara Hassan'], 'sara.hassan@example.com')).toBe('Sara Hassan');
    expect(findName(['Sara Hassan', 'Full Stack'], 'shassan@example.com')).toBe('Sara Hassan');
  });

  it('does not need the email: a different address leaves the first line winning', () => {
    expect(findName(['Sara Hassan', 'Full Stack'], 'contact@example.com')).toBe('Sara Hassan');
  });

  it('prefers the biggest text on the page over an earlier, smaller line', () => {
    const layout: CvLayout = {
      lines: [
        { text: 'Full Stack', fontSize: 12, bold: false },
        { text: 'Sara Hassan', fontSize: 26, bold: false },
      ],
    };
    expect(findName(['Full Stack', 'Sara Hassan'], undefined, layout)).toBe('Sara Hassan');
  });

  it('does not penalise a name in Arabic script for failing to match a Latin email', () => {
    expect(findName(['أحمد محمد', 'Full Stack'], 'ahmed.mohamed@example.com')).toBe('أحمد محمد');
  });

  it('finds a name that shares its line with a phone number or other details', () => {
    expect(findName(['Sara Hassan  +20-1012345678'], undefined)).toBe('Sara Hassan');
    expect(findName(['Sara Hassan | Cairo | sara@example.com'], undefined)).toBe('Sara Hassan');
  });

  it('keeps a name with a double space in it as one name', () => {
    expect(findName(['  Omar  Khaled  '], undefined)).toBe('Omar Khaled');
  });

  it('does not take an icon glyph plus a link label, or a heading, as a name', () => {
    // "ï" is how a symbol font's LinkedIn icon can come out of a PDF.
    expect(findName(['ï LinkedIn Profile', 'Personal Information'], undefined)).toBeUndefined();
    expect(findName(['§ GitHub Profile', 'Sara Hassan'], undefined)).toBe('Sara Hassan');
  });

  it('accepts an initial written with a full stop', () => {
    expect(findName(['Sara J. Hassan'], undefined)).toBe('Sara J. Hassan');
    expect(findName(['Sara J Hassan'], undefined)).toBeUndefined();
  });

  it('takes the layout size from the line that holds a name found in a segment', () => {
    const layout: CvLayout = {
      lines: [
        { text: 'Full Stack', fontSize: 11, bold: false },
        { text: 'Sara Hassan +20-1012345678', fontSize: 20, bold: false },
      ],
    };
    const [stack, name] = nameCandidates(['Full Stack', 'Sara Hassan  +20-1012345678'], undefined, layout);
    expect(stack?.features.relativeSize).toBeCloseTo(0.55);
    expect(name?.features.relativeSize).toBe(1);
  });

  it('gives nothing for no lines or only blank lines', () => {
    expect(findName([], undefined)).toBeUndefined();
    expect(findName(['', '   ', ''], 'sara@example.com')).toBeUndefined();
  });

  it('breaks an exact tie in favour of the earlier line', () => {
    const layout: CvLayout = {
      lines: [
        { text: 'Omar Khaled', fontSize: 20, bold: false },
        { text: 'Sara Hassan', fontSize: 20, bold: false },
      ],
    };
    // Same size, no email, no other signal: only position differs.
    expect(findName(['Omar Khaled', 'Sara Hassan'], undefined, layout)).toBe('Omar Khaled');
  });

  it('counts the 150th line but not the 151st', () => {
    // Blank lines do not move a name down (its position counts non-blank lines), so it still needs no evidence.
    const blanksThen = (n: number) => [...Array.from({ length: n }, () => ''), 'Sara Hassan'];
    expect(findName(blanksThen(149), undefined)).toBe('Sara Hassan'); // 150th line
    expect(findName(blanksThen(150), undefined)).toBeUndefined(); // 151st line
  });

  it('lets a wrong or missing layout fall back to the text alone', () => {
    const layout: CvLayout = { lines: [{ text: 'Unrelated Text', fontSize: 40, bold: true }] };
    expect(findName(['Omar Khaled', 'Cairo Egypt'], undefined, layout)).toBe('Omar Khaled');
  });
});

// The fixes from the 38-CV test run (test/cvs/software-developer, local only). Each case is a pattern
// seen there, rebuilt with invented names.
describe('findName: a name that is not at the very top needs evidence', () => {
  const FILLER = ['CONTACT', 'a.vaughn@example.com', '(123) 456-7890', 'Austin, TX', 'LinkedIn', 'EDUCATION'];

  it('does not guess a degree, a skill or a heading from further down', () => {
    // "Bachelor of Science", "Web API Entity Framework" and "KEY ACHIEVEMENTS" all pass the gate.
    expect(findName([...FILLER, 'Bachelor of Science', 'Computer Science'], undefined)).toBeUndefined();
    expect(findName([...FILLER, 'Web API Entity Framework'], 'other@example.com')).toBeUndefined();
    expect(findName([...FILLER, 'KEY ACHIEVEMENTS'], undefined)).toBeUndefined();
  });

  it('still takes a name near the top without any evidence', () => {
    expect(findName(['Omar Khaled', 'Cairo Egypt'], undefined)).toBe('Omar Khaled');
    expect(findName(['Curriculum Vitae', 'Software Engineer', 'Omar Khaled'], undefined)).toBe('Omar Khaled');
  });

  it('takes a name further down when the email agrees with it', () => {
    expect(findName([...FILLER, 'Bachelor of Science', 'ALARIC VAUGHN'], 'a.vaughn@example.com')).toBe('ALARIC VAUGHN');
  });

  it('takes a name further down when it is the biggest text on the page', () => {
    const layout: CvLayout = {
      lines: [
        { text: 'Bachelor of Science', fontSize: 11, bold: false },
        { text: 'PHAM DO TU ANH', fontSize: 28, bold: false },
      ],
    };
    expect(findName([...FILLER, 'Bachelor of Science', 'PHAM DO TU ANH'], undefined, layout)).toBe('PHAM DO TU ANH');
  });

  it('looks past the tenth line for such a name, but not for one with no evidence', () => {
    const lines = [...Array.from({ length: 40 }, (_, i) => `line ${i} of some sentence here`), 'Sara Hassan'];
    expect(findName(lines, 'sara.hassan@example.com')).toBe('Sara Hassan');
    expect(findName(lines, undefined)).toBeUndefined();
  });
});

describe('nameCandidates: a name over two lines, a labelled name, a list', () => {
  it('joins two single-word lines that sit together at the top', () => {
    const lines = ['ENRIQUE', 'VERAGOZA', 'Front-End Developer', 'e.veragoza@example.com'];
    expect(findName(lines, 'e.veragoza@example.com')).toBe('ENRIQUE VERAGOZA');
  });

  it('does not join a one-word line with a heading below it', () => {
    expect(findName(['Sara', 'Experience'], undefined)).toBeUndefined();
  });

  it('reads the name after a label, in English and Vietnamese', () => {
    expect(findName(['Name : Sara Hassan', 'Cairo'], undefined)).toBe('Sara Hassan');
    const lines = [...Array.from({ length: 15 }, () => 'a line of text that is not a name'), 'Họ và tên : Nguyễn Lương Bình'];
    expect(findName(lines, undefined)).toBe('Nguyễn Lương Bình');
  });

  it('does not take an item of a long skills list as a name', () => {
    const lines = ['Objective', 'Skills', 'JavaScript | HTML | PHP | Python | Problem Solving | Teamwork', 'jessica hue'];
    expect(findName(lines, 'jessicahue@example.com')).toBe('jessica hue');
    expect(nameCandidates(lines, undefined).map((c) => c.text)).not.toContain('Problem Solving');
  });
});

// Left over after the first 38-CV fixes: three ways a non-name still came out as the name.
describe('findName: false names that remained', () => {
  it('does not join a word with itself ("HCM" above "HCM" is a place twice, not a name)', () => {
    expect(findName(['HCM', 'HCM', 'SUMMARY'], undefined)).toBeUndefined();
    expect(findName(['Sara', 'sara', 'SUMMARY'], undefined)).toBeUndefined();
  });

  it('does not take a place as a name, but keeps a surname that is also a common word', () => {
    expect(findName(['Ho Chi Minh City', 'Summary'], undefined)).toBeUndefined();
    expect(findName(['Sarah Ward', 'Summary'], undefined)).toBe('Sarah Ward');
    expect(findName(['Omar Street', 'Cairo'], undefined)).toBeUndefined();
  });

  it('does not take a section heading as a name, even on the first lines', () => {
    expect(findName(['Soft Skill', 'Technical Stacks', 'Cairo'], undefined)).toBeUndefined();
    expect(findName(['KEY ACHIEVEMENTS', 'Hobbies And Interests'], undefined)).toBeUndefined();
  });

  it('does not let a degree or job title earn evidence from its size alone', () => {
    const FRONT = ['CONTACT', 'd.nitao@example.com', '(123) 456-7890', 'Hayward, CA', 'LinkedIn', 'Github', 'EDUCATION'];
    const layout: CvLayout = {
      lines: [
        { text: 'Bachelor of Science', fontSize: 14, bold: true },
        { text: 'Cal State Hayward', fontSize: 11, bold: false },
      ],
    };
    // "Bachelor of Science" is the biggest candidate, but it holds a degree word, so size does not vouch for it.
    expect(findName([...FRONT, 'Bachelor of Science', 'Cal State Hayward'], undefined, layout)).toBeUndefined();
  });

  describe('when every candidate is drawn at the same size', () => {
    const FRONT = [
      'D E E NI TAOJUNIOR FRONT-END DEVELOPER',
      'CONTACT',
      'd.nitao@example.com',
      '(123) 456-7890',
      'Hayward, CA',
      'LinkedIn',
      'Github',
      'EDUCATION',
    ];

    it('does not count "the biggest text" as evidence: all of them are', () => {
      const layout: CvLayout = {
        lines: [
          { text: 'Bachelor of Science', fontSize: 11, bold: false },
          { text: 'Cal State Hayward', fontSize: 11, bold: false },
        ],
      };
      expect(findName([...FRONT, 'Bachelor of Science', 'Cal State Hayward'], undefined, layout)).toBeUndefined();
    });

    it('still counts it when the name really is bigger than the other candidates', () => {
      const layout: CvLayout = {
        lines: [
          { text: 'Bachelor of Science', fontSize: 11, bold: false },
          { text: 'ALARIC VAUGHN', fontSize: 28, bold: false },
        ],
      };
      expect(findName([...FRONT, 'Bachelor of Science', 'ALARIC VAUGHN'], undefined, layout)).toBe('ALARIC VAUGHN');
    });
  });
});
