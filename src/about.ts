export interface ProfileInfo {
  handle: string
  fullHandle: string
  pronunciation: string
  username: string
  role: string
  location: string
  githubUrl: string
}

export interface CareerEntry {
  organization: string
  period: string
  role: string
}

export interface EducationEntry {
  institution: string
  degree: string
  period: string
}

export interface CertificationEntry {
  name: string
  date?: string
}

export interface ExternalLinkEntry {
  label: string
  emoji: string
  url: string
  host: string
}

export const profile: ProfileInfo = {
  handle: 'asynct',
  fullHandle: 'asynct',
  pronunciation: 'əˈsɪŋkt',
  username: 'awayatakuma',
  role: 'Software Engineer',
  location: 'Tokyo, Japan',
  githubUrl: 'https://github.com/awayatakuma',
}

export const careerHistory: ReadonlyArray<CareerEntry> = [
  {
    organization: 'Amazon Web Services',
    period: '2024/12 – present',
    role: 'Customer Support Engineer',
  },
  {
    organization: 'Tokyo Robotics',
    period: '2023/12 – 2024/11',
    role: 'Software Engineer / Robotics Engineer',
  },
  {
    organization: 'Recruit Co., Ltd.',
    period: '2019/04 – 2024/01',
    role: 'Software Engineer / Offshore Project Manager',
  },
  {
    organization: 'Consumer Affairs Agency',
    period: '2018/05 – 2019/03',
    role: 'Researcher / Data Analyst',
  },
]

export const educationHistory: ReadonlyArray<EducationEntry> = [
  {
    institution: 'Osaka University',
    degree: 'M.A. in Economics',
    period: '2017/04 – 2019/03',
  },
  {
    institution: 'Osaka University',
    degree: 'B.A. in Economics',
    period: '2013/04 – 2017/03',
  },
]

export const certifications: ReadonlyArray<CertificationEntry> = [
  {
    name: 'TOEIC: 905',
    date: '2017/01',
  },
  {
    name: 'Applied Information Technology Engineer Examination',
    date: '2020/12',
  },
  {
    name: 'Database Specialist Examination',
    date: '2022/12',
  },
  {
    name: 'ORACLE MASTER Silver DBA 2019',
    date: '2023/05',
  },
  {
    name: 'ORACLE MASTER Gold DBA 2019',
    date: '2023/05',
  },
  {
    name: 'AWS Certified Solutions Architect - Associate',
    date: '2024/07',
  },
  {
    name: 'AWS Certified Solutions Architect - Professional',
    date: '2024/08',
  },
  {
    name: 'AtCoder: Green Rate: 1095 (Highest)',
  },
]

export const contactAddress = 'takuma.awaya[at]gmail.com'
export const contactSnippet = `let mail = '${contactAddress}'`

export const externalLinks: ReadonlyArray<ExternalLinkEntry> = [
  {
    label: 'asynct-favs',
    emoji: '📒',
    url: 'https://scrapbox.io/asynctp-favs/',
    host: 'scrapbox.io',
  },
  {
    label: 'asynct-biz-notes',
    emoji: '📕',
    url: 'https://scrapbox.io/awayatakuma-biz-notes/',
    host: 'scrapbox.io',
  },
  {
    label: 'asynct-zatsu-notes',
    emoji: '📝',
    url: 'https://note.com/asynctp/',
    host: 'note.com',
  },
  {
    label: 'asynctのブックマーク - はてなブックマーク',
    emoji: '🔖',
    url: 'https://b.hatena.ne.jp/asynctp/bookmark',
    host: 'b.hatena.ne.jp',
  },
]
