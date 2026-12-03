import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(
  path.resolve(process.cwd(), 'backend', 'package.json')
);
const admin = require('firebase-admin');
const { FieldValue, Timestamp } = require('firebase-admin/firestore');

const EXPECTED_PROJECT_ID = 'msgi-app-b5dc8';

function assertEmulatorSafety() {
  const firestoreHost = (process.env.FIRESTORE_EMULATOR_HOST || '').trim();
  if (!firestoreHost) {
    throw new Error(
      'ABORTED: FIRESTORE_EMULATOR_HOST must be set (e.g. 127.0.0.1:8080). Refusing to run without explicit emulator configuration.'
    );
  }
  const hostOnly = firestoreHost.split(':')[0].toLowerCase();
  if (hostOnly !== '127.0.0.1' && hostOnly !== 'localhost' && hostOnly !== '0.0.0.0') {
    throw new Error(
      `ABORTED: FIRESTORE_EMULATOR_HOST (${firestoreHost}) is not a local emulator host.`
    );
  }
  const configuredProject = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GCLOUD_PROJECT ||
    EXPECTED_PROJECT_ID
  ).trim();
  if (configuredProject !== EXPECTED_PROJECT_ID) {
    throw new Error(
      `ABORTED: Project ID must be "${EXPECTED_PROJECT_ID}", got "${configuredProject}".`
    );
  }
}

function normalizeText(v) {
  return String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function extractTokens(v) {
  const norm = normalizeText(v);
  if (!norm) return [];
  return Array.from(
    new Set(
      norm
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 2 && t.length <= 40 && !/^\d{8,}$/.test(t))
    )
  );
}

function buildProfileKeywords(p) {
  const exact = [];
  const prefixes = [];
  const seenExact = new Set();
  const seenPrefix = new Set();

  const add = (raw, withPrefix = true) => {
    for (const token of extractTokens(raw)) {
      if (!seenExact.has(token)) {
        seenExact.add(token);
        exact.push(token);
      }
      if (withPrefix && token.length >= 2) {
        const maxLen = Math.min(token.length - 1, 10);
        for (let len = 2; len <= maxLen; len += 1) {
          const pref = token.slice(0, len);
          if (!seenExact.has(pref) && !seenPrefix.has(pref)) {
            seenPrefix.add(pref);
            prefixes.push(pref);
          }
        }
      }
    }
  };

  add(p.displayName, true);
  add(p.company, true);
  add(p.industry, true);
  add(p.currentRole, true);
  add(p.departmentId, true);
  add(p.branchCode, false);
  add(p.batchId, false);
  add(p.location, true);
  add(p.country, false);
  add(p.headline, false);
  for (const s of p.skills) add(s, true);
  for (const m of p.mentorTopics) add(m, true);

  return [...exact, ...prefixes.filter((x) => !seenExact.has(x))].slice(0, 100);
}

function buildJobKeywords(j) {
  const tokens = new Set([
    `facet_emp_${j.employmentType}`,
    `facet_mode_${j.workMode}`,
    `facet_exp_${j.experienceLevel}`,
  ]);
  for (const field of [j.title, j.companyName, j.location, ...j.requiredSkills, ...j.preferredSkills]) {
    for (const t of extractTokens(field)) {
      tokens.add(t);
    }
  }
  return Array.from(tokens).slice(0, 100);
}

const DEMO_ALUMNI = [
  {
    id: 'demo_alum_01',
    displayName: 'Aarav Sundaram',
    branchCode: 'MSEC',
    departmentId: 'CSE',
    admissionYear: 2016,
    graduationYear: 2020,
    currentRole: 'Senior Software Engineer',
    company: 'CloudVerve Systems',
    industry: 'Cloud Computing',
    location: 'Bengaluru',
    country: 'India',
    headline: 'Distributed Systems & Go Engineer at CloudVerve Systems',
    bio: 'Building resilient cloud-native platforms and mentoring MSGI CSE students.',
    experienceSummary: '4+ years in Kubernetes, Go, and microservices architecture.',
    skills: ['Go', 'Kubernetes', 'TypeScript', 'AWS'],
    isMentor: true,
    mentorTopics: ['Backend Systems', 'Cloud Careers'],
    openToInternships: true,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_02',
    displayName: 'Ananya Krishnan',
    branchCode: 'MSSM',
    departmentId: 'MBA',
    admissionYear: 2017,
    graduationYear: 2019,
    currentRole: 'Co-Founder & CEO',
    company: 'FinNova Ledger Labs',
    industry: 'FinTech',
    location: 'Chennai',
    country: 'India',
    headline: 'Co-Founder & CEO building MSME credit infrastructure',
    bio: 'Entrepreneur focused on digital banking and SME lending across South India.',
    experienceSummary: 'Founded FinNova Ledger Labs after product leadership in FinTech.',
    skills: ['Product Strategy', 'FinTech', 'SQL', 'Financial Modeling'],
    isMentor: true,
    mentorTopics: ['Startups', 'Product Management'],
    openToInternships: true,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_03',
    displayName: 'Bhavna Venkatesh',
    branchCode: 'MCW',
    departmentId: 'AI&DS',
    admissionYear: 2019,
    graduationYear: 2023,
    currentRole: 'M.S. Research Scholar',
    company: 'Nordic Institute of Technology',
    industry: 'Higher Studies & AI Research',
    location: 'Zurich',
    country: 'Switzerland',
    headline: 'Pursuing M.S. in Machine Learning & Computer Vision',
    bio: 'Graduate student researching efficient vision transformers.',
    experienceSummary: 'Published 2 workshops in medical imaging ML.',
    skills: ['Python', 'PyTorch', 'Computer Vision', 'TypeScript'],
    isMentor: true,
    mentorTopics: ['MS Applications', 'ML Research'],
    openToInternships: false,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_04',
    displayName: 'Charan Rajagopal',
    branchCode: 'MSEC',
    departmentId: 'ECE',
    admissionYear: 2014,
    graduationYear: 2018,
    currentRole: 'Principal Embedded Architect',
    company: 'VoltEdge Mobility',
    industry: 'Automotive & EV',
    location: 'Chennai',
    country: 'India',
    headline: 'EV Battery Management & Embedded Firmware Lead',
    bio: 'Designing ISO-26262 compliant firmware for electric two-wheelers.',
    experienceSummary: '6 years in Embedded C, RTOS, and CAN bus systems.',
    skills: ['Embedded C', 'RTOS', 'CAN Bus', 'Python'],
    isMentor: true,
    mentorTopics: ['Embedded Systems', 'EV Careers'],
    openToInternships: true,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_05',
    displayName: 'Deepika Natarajan',
    branchCode: 'IIET',
    departmentId: 'IT',
    admissionYear: 2018,
    graduationYear: 2022,
    currentRole: 'Frontend Engineer',
    company: 'PixelCraft Studio',
    industry: 'SaaS & Design Tools',
    location: 'Hyderabad',
    country: 'India',
    headline: 'React & React Native UI Engineer at PixelCraft Studio',
    bio: 'Crafting accessible mobile and web design systems.',
    experienceSummary: '2.5 years building cross-platform React Native apps.',
    skills: ['React', 'React Native', 'TypeScript', 'GraphQL'],
    isMentor: false,
    mentorTopics: [],
    openToInternships: false,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_06',
    displayName: 'Eshwar Balasubramanian',
    branchCode: 'MSEC',
    departmentId: 'Mech',
    admissionYear: 2013,
    graduationYear: 2017,
    currentRole: 'Founder & Managing Director',
    company: 'AeroForge Robotics',
    industry: 'Robotics & Manufacturing',
    location: 'Pune',
    country: 'India',
    headline: 'Founder building autonomous warehouse robotics',
    bio: 'Entrepreneur and mechanical engineer scaling industrial automation.',
    experienceSummary: '7 years in CAD, mechatronics, and startup operations.',
    skills: ['CAD', 'ROS2', 'Python', 'Supply Chain'],
    isMentor: true,
    mentorTopics: ['Hardware Startups', 'Robotics'],
    openToInternships: true,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_07',
    displayName: 'Farhana Begum',
    branchCode: 'MCW',
    departmentId: 'CSE',
    admissionYear: 2017,
    graduationYear: 2021,
    currentRole: 'Security Engineer',
    company: 'ShieldNet Cyber',
    industry: 'Cybersecurity',
    location: 'Bengaluru',
    country: 'India',
    headline: 'Application Security & Cloud IAM Specialist',
    bio: 'Securing fintech APIs and conducting threat modeling.',
    experienceSummary: '3+ years in AppSec, OAuth2, and Kubernetes security.',
    skills: ['AppSec', 'Kubernetes', 'Python', 'AWS'],
    isMentor: true,
    mentorTopics: ['Cybersecurity', 'Cloud Security'],
    openToInternships: false,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_08',
    displayName: 'Gautham Srinivasan',
    branchCode: 'NEST',
    departmentId: 'EEE',
    admissionYear: 2015,
    graduationYear: 2019,
    currentRole: 'Smart Grid Analyst',
    company: 'Helios Grid Energy',
    industry: 'CleanTech & Energy',
    location: 'Mumbai',
    country: 'India',
    headline: 'Renewable Microgrid & Power Systems Engineer',
    bio: 'Optimizing solar-storage dispatch across commercial campuses.',
    experienceSummary: '5 years in power electronics and energy analytics.',
    skills: ['MATLAB', 'Python', 'Power Systems', 'SQL'],
    isMentor: false,
    mentorTopics: [],
    openToInternships: false,
    contactPermitted: false,
  },
  {
    id: 'demo_alum_09',
    displayName: 'Harini Parthasarathy',
    branchCode: 'MSEC',
    departmentId: 'Civil',
    admissionYear: 2016,
    graduationYear: 2020,
    currentRole: 'Structural Design Lead',
    company: 'UrbanSpan Infra',
    industry: 'Infrastructure & Construction',
    location: 'Chennai',
    country: 'India',
    headline: 'Sustainable Metro & Bridge Structural Engineer',
    bio: 'Designing seismic-resilient transit structures.',
    experienceSummary: '4 years in STAAD.Pro, BIM, and green concrete.',
    skills: ['AutoCAD', 'BIM', 'STAAD.Pro', 'Project Management'],
    isMentor: true,
    mentorTopics: ['Civil Design', 'GATE Prep'],
    openToInternships: true,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_10',
    displayName: 'Ishaan Kulkarni',
    branchCode: 'IIET',
    departmentId: 'CSE',
    admissionYear: 2020,
    graduationYear: 2024,
    currentRole: 'M.Tech Graduate Student',
    company: 'Deccan Institute of Science',
    industry: 'Higher Education',
    location: 'Bengaluru',
    country: 'India',
    headline: 'M.Tech in Data Science & Distributed Systems',
    bio: 'Pursuing postgraduate research in stream processing.',
    experienceSummary: 'GATE qualifier and teaching assistant for databases.',
    skills: ['Python', 'Apache Kafka', 'SQL', 'Java'],
    isMentor: false,
    mentorTopics: [],
    openToInternships: false,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_11',
    displayName: 'Janani Raghavan',
    branchCode: 'MSSM',
    departmentId: 'MBA',
    admissionYear: 2018,
    graduationYear: 2020,
    currentRole: 'Product Marketing Manager',
    company: 'VeriPulse Health',
    industry: 'HealthTech',
    location: 'London',
    country: 'United Kingdom',
    headline: 'B2B HealthTech GTM & Product Strategy',
    bio: 'Scaling clinical workflow software across UK clinics.',
    experienceSummary: '4 years in SaaS marketing and enterprise launches.',
    skills: ['Product Strategy', 'SQL', 'Growth Analytics', 'CRM'],
    isMentor: true,
    mentorTopics: ['MBA Careers', 'Product Marketing'],
    openToInternships: false,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_12',
    displayName: 'Karthikeya Menon',
    branchCode: 'MSEC',
    departmentId: 'AI&DS',
    admissionYear: 2019,
    graduationYear: 2023,
    currentRole: 'Machine Learning Engineer',
    company: 'SignalMind AI',
    industry: 'Artificial Intelligence',
    location: 'Bengaluru',
    country: 'India',
    headline: 'NLP & Retrieval Systems Engineer at SignalMind AI',
    bio: 'Productionizing LLM evaluation and vector search pipelines.',
    experienceSummary: '2 years in PyTorch, Python, and FastAPI.',
    skills: ['Python', 'PyTorch', 'FastAPI', 'Docker'],
    isMentor: true,
    mentorTopics: ['ML Engineering', 'Portfolio Reviews'],
    openToInternships: true,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_13',
    displayName: 'Lavanya Subramanian',
    branchCode: 'MCW',
    departmentId: 'ECE',
    admissionYear: 2015,
    graduationYear: 2019,
    currentRole: 'VLSI Verification Engineer',
    company: 'SiliconCrest Semi',
    industry: 'Semiconductors',
    location: 'Hyderabad',
    country: 'India',
    headline: 'SoC Functional Verification & SystemVerilog Lead',
    bio: 'Verifying next-gen low-power edge AI accelerators.',
    experienceSummary: '5 years in UVM, SystemVerilog, and RTL verification.',
    skills: ['SystemVerilog', 'UVM', 'Embedded C', 'Python'],
    isMentor: true,
    mentorTopics: ['VLSI Careers', 'Core ECE'],
    openToInternships: false,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_14',
    displayName: 'Manoj Prabhakar',
    branchCode: 'MSEC',
    departmentId: 'IT',
    admissionYear: 2012,
    graduationYear: 2016,
    currentRole: 'Engineering Manager',
    company: 'Kaveri Commerce',
    industry: 'E-Commerce',
    location: 'Chennai',
    country: 'India',
    headline: 'Leading Checkout & Payments Platform Teams',
    bio: 'Scaling high-throughput Node.js and TypeScript services.',
    experienceSummary: '8 years in full-stack engineering and team leadership.',
    skills: ['TypeScript', 'Node.js', 'React', 'PostgreSQL'],
    isMentor: true,
    mentorTopics: ['System Design', 'Career Growth'],
    openToInternships: true,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_15',
    displayName: 'Nandini Deshmukh',
    branchCode: 'NEST',
    departmentId: 'CSE',
    admissionYear: 2018,
    graduationYear: 2022,
    currentRole: 'PhD Research Fellow',
    company: 'Alpine Federal University',
    industry: 'Higher Studies & Academia',
    location: 'Munich',
    country: 'Germany',
    headline: 'PhD Researcher in Formal Verification & Compilers',
    bio: 'Doctoral candidate working on memory-safe static analyzers.',
    experienceSummary: 'Master’s in CS followed by PhD fellowship in Munich.',
    skills: ['Rust', 'C++', 'Compilers', 'Python'],
    isMentor: true,
    mentorTopics: ['PhD Applications', 'European Universities'],
    openToInternships: false,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_16',
    displayName: 'Omkar Viswanathan',
    branchCode: 'IIET',
    departmentId: 'Mech',
    admissionYear: 2016,
    graduationYear: 2020,
    currentRole: 'Thermal Systems Engineer',
    company: 'AstraPropulsion',
    industry: 'Aerospace',
    location: 'Bengaluru',
    country: 'India',
    headline: 'Propulsion & CFD Simulation Engineer',
    bio: 'Modeling thermal management for small-satellite thrusters.',
    experienceSummary: '4 years in ANSYS Fluent, Python, and thermal testing.',
    skills: ['ANSYS', 'CAD', 'Python', 'Thermodynamics'],
    isMentor: false,
    mentorTopics: [],
    openToInternships: false,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_17',
    displayName: 'Pavithra Chandrasekar',
    branchCode: 'MCW',
    departmentId: 'IT',
    admissionYear: 2019,
    graduationYear: 2023,
    currentRole: 'Mobile App Developer',
    company: 'FinNova Ledger Labs',
    industry: 'FinTech',
    location: 'Chennai',
    country: 'India',
    headline: 'React Native & TypeScript Developer at FinNova',
    bio: 'Building offline-first merchant payment apps.',
    experienceSummary: '1.5 years in React Native, Expo, and Firebase.',
    skills: ['React Native', 'TypeScript', 'Firebase', 'React'],
    isMentor: false,
    mentorTopics: [],
    openToInternships: true,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_18',
    displayName: 'Qadir Mohammed',
    branchCode: 'MSEC',
    departmentId: 'EEE',
    admissionYear: 2017,
    graduationYear: 2021,
    currentRole: 'Co-Founder & CTO',
    company: 'ChargeLoop Grid',
    industry: 'CleanTech & EV',
    location: 'Coimbatore',
    country: 'India',
    headline: 'Startup Co-Founder building smart EV charging networks',
    bio: 'Entrepreneur deploying OCPP-compliant chargers across highways.',
    experienceSummary: '3 years leading IoT firmware and cloud telemetry.',
    skills: ['IoT', 'Embedded C', 'Node.js', 'AWS'],
    isMentor: true,
    mentorTopics: ['CleanTech Startups', 'Hardware Prototyping'],
    openToInternships: true,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_19',
    displayName: 'Revathi Iyer',
    branchCode: 'MSSM',
    departmentId: 'MBA',
    admissionYear: 2015,
    graduationYear: 2017,
    currentRole: 'VP of Finance & Strategy',
    company: 'CloudVerve Systems',
    industry: 'Cloud Computing',
    location: 'Singapore',
    country: 'Singapore',
    headline: 'SaaS FP&A and APAC Expansion Leader',
    bio: 'Advising B2B cloud teams on unit economics and fundraising.',
    experienceSummary: '7 years in corporate finance and SaaS strategy.',
    skills: ['Financial Modeling', 'Product Strategy', 'SQL', 'Excel'],
    isMentor: true,
    mentorTopics: ['Finance Careers', 'MBA Networking'],
    openToInternships: false,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_20',
    displayName: 'Sanjay Narayanan',
    branchCode: 'MSEC',
    departmentId: 'CSE',
    admissionYear: 2011,
    graduationYear: 2015,
    currentRole: 'Staff Data Engineer',
    company: 'VeriPulse Health',
    industry: 'HealthTech',
    location: 'Toronto',
    country: 'Canada',
    headline: 'Healthcare Data Lakehouse & Spark Architect',
    bio: 'Designing HIPAA-ready analytics pipelines for clinical trials.',
    experienceSummary: '9 years in Spark, Python, Kubernetes, and SQL.',
    skills: ['Python', 'SQL', 'Kubernetes', 'Apache Spark'],
    isMentor: true,
    mentorTopics: ['Data Engineering', 'International Careers'],
    openToInternships: false,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_21',
    displayName: 'Tamizh Selvan K',
    branchCode: 'NEST',
    departmentId: 'Civil',
    admissionYear: 2018,
    graduationYear: 2022,
    currentRole: 'MBA Candidate',
    company: 'Western Business School',
    industry: 'Higher Studies & Management',
    location: 'Ahmedabad',
    country: 'India',
    headline: 'Pursuing MBA in Operations & Supply Chain',
    bio: 'Former site engineer transitioning into operations consulting.',
    experienceSummary: '2 years in construction planning before MBA.',
    skills: ['Project Management', 'SQL', 'Operations', 'AutoCAD'],
    isMentor: false,
    mentorTopics: [],
    openToInternships: false,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_22',
    displayName: 'Uma Maheshwari',
    branchCode: 'MCW',
    departmentId: 'CSE',
    admissionYear: 2016,
    graduationYear: 2020,
    currentRole: 'Site Reliability Engineer',
    company: 'Kaveri Commerce',
    industry: 'E-Commerce',
    location: 'Bengaluru',
    country: 'India',
    headline: 'Observability, Terraform & Kubernetes SRE',
    bio: 'Keeping high-traffic sale events reliable with zero downtime.',
    experienceSummary: '4 years in SRE, Terraform, Go, and Prometheus.',
    skills: ['Kubernetes', 'Go', 'Terraform', 'AWS'],
    isMentor: true,
    mentorTopics: ['DevOps & SRE', 'Resume Reviews'],
    openToInternships: false,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_23',
    displayName: 'Varun Chakravarthy',
    branchCode: 'IIET',
    departmentId: 'AI&DS',
    admissionYear: 2020,
    graduationYear: 2024,
    currentRole: 'Junior Data Scientist',
    company: 'SignalMind AI',
    industry: 'Artificial Intelligence',
    location: 'Chennai',
    country: 'India',
    headline: 'Time-Series Forecasting & Analytics Engineer',
    bio: 'Building demand-forecasting models for retail logistics.',
    experienceSummary: '1 year in Python, scikit-learn, and SQL.',
    skills: ['Python', 'SQL', 'PyTorch', 'Tableau'],
    isMentor: false,
    mentorTopics: [],
    openToInternships: false,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_24',
    displayName: 'Waseem Akram',
    branchCode: 'MSEC',
    departmentId: 'ECE',
    admissionYear: 2015,
    graduationYear: 2019,
    currentRole: 'Founder & CEO',
    company: 'SenseGrid IoT',
    industry: 'Industrial IoT',
    location: 'Bengaluru',
    country: 'India',
    headline: 'Entrepreneur building predictive maintenance sensors',
    bio: 'Bootstrapped industrial telemetry startup serving 40+ factories.',
    experienceSummary: '5 years in LoRaWAN, Embedded C, and startup sales.',
    skills: ['Embedded C', 'IoT', 'Product Strategy', 'Python'],
    isMentor: true,
    mentorTopics: ['Entrepreneurship', 'IoT Hardware'],
    openToInternships: true,
    contactPermitted: true,
  },
  {
    id: 'demo_alum_25',
    displayName: 'Yamini Gopalan',
    branchCode: 'MCW',
    departmentId: 'IT',
    admissionYear: 2017,
    graduationYear: 2021,
    currentRole: 'Full Stack Developer',
    company: 'PixelCraft Studio',
    industry: 'SaaS & Design Tools',
    location: 'Chennai',
    country: 'India',
    headline: 'TypeScript, React & Node.js Engineer',
    bio: 'Building collaborative canvas features for design teams.',
    experienceSummary: '3 years in TypeScript, React, and PostgreSQL.',
    skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL'],
    isMentor: true,
    mentorTopics: ['Full Stack Web', 'Mock Interviews'],
    openToInternships: true,
    contactPermitted: true,
  },
];

const DEMO_JOBS = [
  {
    jobId: 'demo_job_01',
    publisherUid: 'demo_alum_01',
    companyName: 'CloudVerve Systems',
    title: 'Software Engineer — Cloud Platform (Full-Time)',
    description:
      'Join CloudVerve Systems to build Kubernetes-native control planes and observability APIs for enterprise workloads.',
    responsibilities: [
      'Design and ship Go microservices for cluster telemetry.',
      'Maintain CI/CD pipelines and automated integration tests.',
    ],
    qualifications: ['B.E./B.Tech in CSE or IT (2024/2025 graduates or experienced).'],
    requiredSkills: ['Go', 'Kubernetes', 'TypeScript'],
    preferredSkills: ['AWS', 'Docker'],
    employmentType: 'full_time',
    experienceLevel: 'entry_level',
    experienceMin: 0,
    experienceMax: 2,
    workMode: 'hybrid',
    location: 'Bengaluru, India',
    salaryRange: '12–16 LPA',
    daysUntilDeadline: 25,
    applicationMethod: 'msgi_apply',
    externalApplyUrl: '',
    openings: 3,
    screeningQuestions: ['Describe a distributed or backend project you built.'],
    requireResume: true,
  },
  {
    jobId: 'demo_job_02',
    publisherUid: 'demo_alum_17',
    companyName: 'FinNova Ledger Labs',
    title: 'React Native Mobile Engineering Intern',
    description:
      '6-month paid internship working directly with MSGI alumni engineers on offline-first FinTech mobile experiences.',
    responsibilities: [
      'Implement accessible TypeScript UI screens in React Native.',
      'Write unit tests and optimize list rendering performance.',
    ],
    qualifications: ['Pre-final or final year B.E./B.Tech student with React Native portfolio.'],
    requiredSkills: ['React Native', 'TypeScript', 'React'],
    preferredSkills: ['Firebase'],
    employmentType: 'part_time',
    experienceLevel: 'graduate',
    experienceMin: 0,
    experienceMax: 1,
    workMode: 'onsite',
    location: 'Chennai, India',
    salaryRange: '25,000 / month',
    daysUntilDeadline: 18,
    applicationMethod: 'msgi_apply',
    externalApplyUrl: '',
    openings: 2,
    screeningQuestions: ['Share a link to a mobile or React project you have built.'],
    requireResume: true,
  },
  {
    jobId: 'demo_job_03',
    publisherUid: 'demo_alum_12',
    companyName: 'SignalMind AI',
    title: 'Graduate AI & ML Trainee',
    description:
      'Structured 12-month Graduate Engineer Trainee program covering NLP pipelines, model evaluation, and FastAPI deployment.',
    responsibilities: [
      'Train and benchmark PyTorch NLP models on curated datasets.',
      'Build evaluation harnesses and Python data pipelines.',
    ],
    qualifications: ['2025/2026 B.E./B.Tech in AI&DS, CSE, or IT.'],
    requiredSkills: ['Python', 'PyTorch', 'SQL'],
    preferredSkills: ['FastAPI', 'Docker'],
    employmentType: 'full_time',
    experienceLevel: 'graduate',
    experienceMin: 0,
    experienceMax: 1,
    workMode: 'hybrid',
    location: 'Bengaluru, India',
    salaryRange: '9–11 LPA',
    daysUntilDeadline: 30,
    applicationMethod: 'msgi_apply',
    externalApplyUrl: '',
    openings: 4,
    screeningQuestions: ['Briefly explain an ML model evaluation metric you used recently.'],
    requireResume: true,
  },
  {
    jobId: 'demo_job_04',
    publisherUid: 'demo_alum_04',
    companyName: 'VoltEdge Mobility',
    title: 'Embedded Firmware Engineer — EV Systems',
    description:
      'Develop real-time C firmware for next-generation electric vehicle battery management controllers.',
    responsibilities: [
      'Write deterministic RTOS tasks for CAN telemetry and diagnostics.',
      'Collaborate with hardware validation teams on HIL benches.',
    ],
    qualifications: ['B.E. in ECE or EEE with 1–3 years Embedded C experience.'],
    requiredSkills: ['Embedded C', 'RTOS', 'CAN Bus'],
    preferredSkills: ['Python'],
    employmentType: 'full_time',
    experienceLevel: 'experienced',
    experienceMin: 1,
    experienceMax: 4,
    workMode: 'onsite',
    location: 'Chennai, India',
    salaryRange: '10–15 LPA',
    daysUntilDeadline: 21,
    applicationMethod: 'msgi_apply',
    externalApplyUrl: '',
    openings: 2,
    screeningQuestions: ['Have you worked with STM32 or TI C2000 microcontrollers?'],
    requireResume: true,
  },
  {
    jobId: 'demo_job_05',
    publisherUid: 'demo_alum_05',
    companyName: 'PixelCraft Studio',
    title: 'Frontend Design Systems Contractor (Remote)',
    description:
      '3-month contract role building reusable React + TypeScript component primitives for our SaaS design editor.',
    responsibilities: [
      'Deliver WCAG-compliant React components with unit tests.',
      'Partner with product designers on motion and keyboard navigation.',
    ],
    qualifications: ['Strong TypeScript, React, and CSS architecture skills.'],
    requiredSkills: ['React', 'TypeScript', 'GraphQL'],
    preferredSkills: ['React Native'],
    employmentType: 'contract',
    experienceLevel: 'entry_level',
    experienceMin: 1,
    experienceMax: 3,
    workMode: 'remote',
    location: 'Remote (India)',
    salaryRange: '70,000 / month',
    daysUntilDeadline: 14,
    applicationMethod: 'external_link',
    externalApplyUrl: 'https://careers.example.invalid/pixelcraft/frontend-contract',
    openings: 1,
    screeningQuestions: [],
    requireResume: false,
  },
  {
    jobId: 'demo_job_06',
    publisherUid: 'demo_alum_14',
    companyName: 'Kaveri Commerce',
    title: 'Backend Node.js Engineer (Payments)',
    description:
      'Build idempotent checkout APIs and ledger reconciliation jobs serving millions of monthly orders.',
    responsibilities: [
      'Develop TypeScript/Node.js services backed by PostgreSQL.',
      'Improve p99 latency and observability dashboards.',
    ],
    qualifications: ['1–4 years of production Node.js / TypeScript experience.'],
    requiredSkills: ['TypeScript', 'Node.js', 'PostgreSQL'],
    preferredSkills: ['Kubernetes'],
    employmentType: 'full_time',
    experienceLevel: 'experienced',
    experienceMin: 1,
    experienceMax: 4,
    workMode: 'hybrid',
    location: 'Chennai, India',
    salaryRange: '14–20 LPA',
    daysUntilDeadline: 28,
    applicationMethod: 'msgi_apply',
    externalApplyUrl: '',
    openings: 2,
    screeningQuestions: ['How do you design an idempotent payment webhook handler?'],
    requireResume: true,
  },
  {
    jobId: 'demo_job_07',
    publisherUid: 'demo_alum_07',
    companyName: 'ShieldNet Cyber',
    title: 'Cloud Security Analyst Intern (Remote)',
    description:
      'Remote summer/semester internship auditing IAM policies, API authentication, and container images.',
    responsibilities: [
      'Run automated SAST/DAST scans and triage findings with engineers.',
      'Document security runbooks for Kubernetes workloads.',
    ],
    qualifications: ['Final-year CSE/IT student interested in AppSec and cloud security.'],
    requiredSkills: ['AppSec', 'Python', 'AWS'],
    preferredSkills: ['Kubernetes'],
    employmentType: 'part_time',
    experienceLevel: 'graduate',
    experienceMin: 0,
    experienceMax: 1,
    workMode: 'remote',
    location: 'Remote (India)',
    salaryRange: '22,000 / month',
    daysUntilDeadline: 16,
    applicationMethod: 'msgi_apply',
    externalApplyUrl: '',
    openings: 2,
    screeningQuestions: ['List any CTF, OWASP, or security projects you have completed.'],
    requireResume: true,
  },
  {
    jobId: 'demo_job_08',
    publisherUid: 'demo_alum_02',
    companyName: 'FinNova Ledger Labs',
    title: 'Product Analyst — FinTech Growth',
    description:
      'Analyze merchant onboarding funnels, cohort retention, and credit underwriting metrics.',
    responsibilities: [
      'Write clean SQL queries and build executive KPI dashboards.',
      'Partner with product managers on A/B experiments.',
    ],
    qualifications: ['MBA or B.E./B.Tech graduate with strong SQL and analytical skills.'],
    requiredSkills: ['SQL', 'Product Strategy', 'Financial Modeling'],
    preferredSkills: ['Python'],
    employmentType: 'full_time',
    experienceLevel: 'entry_level',
    experienceMin: 0,
    experienceMax: 2,
    workMode: 'onsite',
    location: 'Chennai, India',
    salaryRange: '8–12 LPA',
    daysUntilDeadline: 20,
    applicationMethod: 'msgi_apply',
    externalApplyUrl: '',
    openings: 1,
    screeningQuestions: ['What metric would you prioritize for a merchant lending app?'],
    requireResume: true,
  },
  {
    jobId: 'demo_job_09',
    publisherUid: 'demo_alum_06',
    companyName: 'AeroForge Robotics',
    title: 'Graduate Mechanical & Robotics Trainee',
    description:
      'Hands-on graduate trainee role designing autonomous mobile robot chassis and ROS2 sensor mounts.',
    responsibilities: [
      'Create 3D CAD assemblies and tolerance stack-ups.',
      'Support prototype assembly and field endurance tests.',
    ],
    qualifications: ['2025/2026 B.E. Mechanical or Mechatronics graduate.'],
    requiredSkills: ['CAD', 'ROS2', 'Python'],
    preferredSkills: ['Supply Chain'],
    employmentType: 'full_time',
    experienceLevel: 'graduate',
    experienceMin: 0,
    experienceMax: 1,
    workMode: 'onsite',
    location: 'Pune, India',
    salaryRange: '6.5–8.5 LPA',
    daysUntilDeadline: 24,
    applicationMethod: 'msgi_apply',
    externalApplyUrl: '',
    openings: 3,
    screeningQuestions: ['Describe a mechanical or robotics hardware build you led.'],
    requireResume: true,
  },
  {
    jobId: 'demo_job_10',
    publisherUid: 'demo_alum_24',
    companyName: 'SenseGrid IoT',
    title: 'IoT Telemetry Firmware Contractor',
    description:
      '4-month contract to implement low-power LoRaWAN sensor sleep modes and OTA diagnostics.',
    responsibilities: [
      'Optimize microcontroller power consumption for battery nodes.',
      'Validate packet reliability with Python test harnesses.',
    ],
    qualifications: ['1+ years in Embedded C and wireless sensor protocols.'],
    requiredSkills: ['Embedded C', 'IoT', 'Python'],
    preferredSkills: ['RTOS'],
    employmentType: 'contract',
    experienceLevel: 'experienced',
    experienceMin: 1,
    experienceMax: 5,
    workMode: 'remote',
    location: 'Remote (Bengaluru / India)',
    salaryRange: '65,000 / month',
    daysUntilDeadline: 12,
    applicationMethod: 'external_link',
    externalApplyUrl: 'https://careers.example.invalid/sensegrid/iot-firmware',
    openings: 1,
    screeningQuestions: [],
    requireResume: false,
  },
  {
    jobId: 'demo_job_hybrid_frontend',
    publisherUid: 'demo_alum_01',
    companyName: 'Nexora Digital Technologies',
    title: 'Frontend Developer',
    description:
      'Develop responsive web applications, implement reusable React components, integrate REST APIs, and collaborate with backend and UI/UX teams.',
    responsibilities: [
      'Implement reusable, responsive React and TypeScript components.',
      'Integrate REST APIs and collaborate with backend and UI/UX teams.',
    ],
    qualifications: [
      'Eligible Departments: CSE, IT, ECE',
      'Eligible Graduation Years: 2024–2027',
      'Experience: Graduate / Entry Level',
    ],
    requiredSkills: ['React', 'TypeScript', 'JavaScript', 'HTML', 'CSS'],
    preferredSkills: ['REST APIs'],
    employmentType: 'full_time',
    experienceLevel: 'entry_level',
    experienceMin: 0,
    experienceMax: 2,
    workMode: 'hybrid',
    location: 'Chennai, Tamil Nadu',
    salaryRange: '₹4–6 LPA',
    applicationDeadlineMs: new Date('2026-12-31T23:59:59+05:30').getTime(),
    applicationMethod: 'msgi_apply',
    externalApplyUrl: '',
    openings: 3,
    screeningQuestions: ['Share a React or TypeScript web application you have built.'],
    requireResume: true,
  },
  {
    jobId: 'demo_job_parttime_embedded',
    publisherUid: 'demo_alum_04',
    companyName: 'CircuitNova Innovations',
    title: 'Embedded Systems Intern',
    description:
      'Assist in developing embedded applications, testing microcontroller-based systems, integrating sensors, and debugging IoT prototypes.',
    responsibilities: [
      'Develop and test microcontroller-based embedded applications.',
      'Integrate sensors and debug IoT hardware prototypes.',
    ],
    qualifications: [
      'Eligible Departments: ECE, EEE, E&I',
      'Eligible Graduation Years: 2025–2028',
      'Experience: Internship / Fresher',
    ],
    requiredSkills: ['Embedded C', 'Arduino', 'ESP32', 'IoT', 'Sensors'],
    preferredSkills: ['UART', 'I2C'],
    employmentType: 'part_time',
    experienceLevel: 'graduate',
    experienceMin: 0,
    experienceMax: 1,
    workMode: 'onsite',
    location: 'Coimbatore, Tamil Nadu',
    salaryRange: '₹10,000–₹15,000 per month',
    applicationDeadlineMs: new Date('2027-01-10T23:59:59+05:30').getTime(),
    applicationMethod: 'msgi_apply',
    externalApplyUrl: '',
    openings: 2,
    screeningQuestions: ['Describe a microcontroller or IoT sensor project you worked on.'],
    requireResume: true,
  },
  {
    jobId: 'demo_job_remote_analyst',
    publisherUid: 'demo_alum_12',
    companyName: 'QuantEdge Analytics',
    title: 'Data Analyst',
    description:
      'Analyze datasets, prepare dashboards, identify trends, generate reports, and communicate data-driven insights to business teams.',
    responsibilities: [
      'Analyze structured datasets and build interactive Power BI dashboards.',
      'Identify trends, generate reports, and present insights to business teams.',
    ],
    qualifications: [
      'Eligible Departments: CSE, IT, AI&DS, ECE',
      'Eligible Graduation Years: 2024–2027',
      'Experience: Graduate / Entry Level',
    ],
    requiredSkills: ['Python', 'SQL', 'Excel', 'Power BI', 'Statistics'],
    preferredSkills: ['Data Visualization'],
    employmentType: 'full_time',
    experienceLevel: 'entry_level',
    experienceMin: 0,
    experienceMax: 2,
    workMode: 'remote',
    location: 'Remote — India',
    salaryRange: '₹5–7 LPA',
    applicationDeadlineMs: new Date('2027-01-15T23:59:59+05:30').getTime(),
    applicationMethod: 'msgi_apply',
    externalApplyUrl: '',
    openings: 2,
    screeningQuestions: ['Explain a dataset analysis or dashboard project you completed.'],
    requireResume: true,
  },
  {
    jobId: 'demo_job_onsite_trainee',
    publisherUid: 'demo_alum_14',
    companyName: 'VoltAxis Engineering Systems',
    title: 'Graduate Trainee Engineer',
    description:
      'Participate in engineering projects, support hardware testing, troubleshoot technical issues, and work with experienced engineering teams.',
    responsibilities: [
      'Support hardware testing and troubleshoot technical issues.',
      'Collaborate with senior engineering teams on product validation.',
    ],
    qualifications: [
      'Eligible Departments: ECE, EEE, Mechanical',
      'Eligible Graduation Years: 2025–2027',
      'Experience: Graduate / Fresher',
    ],
    requiredSkills: ['C', 'C++', 'Digital Electronics', 'Problem Solving'],
    preferredSkills: ['Oscilloscope', 'Debugging'],
    employmentType: 'full_time',
    experienceLevel: 'graduate',
    experienceMin: 0,
    experienceMax: 1,
    workMode: 'onsite',
    location: 'Bengaluru, Karnataka',
    salaryRange: '₹3.5–5 LPA',
    applicationDeadlineMs: new Date('2027-01-20T23:59:59+05:30').getTime(),
    applicationMethod: 'msgi_apply',
    externalApplyUrl: '',
    openings: 4,
    screeningQuestions: ['Describe a hardware or C/C++ engineering project you built.'],
    requireResume: true,
  },
  {
    jobId: 'demo_job_hybrid_uiux',
    publisherUid: 'demo_alum_05',
    companyName: 'PixelSpring Creative Labs',
    title: 'UI/UX Design Assistant',
    description:
      'Assist with designing mobile and web interfaces, creating wireframes, preparing prototypes, and improving user experience through design feedback.',
    responsibilities: [
      'Design mobile and web wireframes and interactive Figma prototypes.',
      'Conduct user research and iterate on interfaces from design feedback.',
    ],
    qualifications: [
      'Eligible Departments: All departments',
      'Eligible Graduation Years: 2024–2028',
      'Experience: Internship / Entry Level',
    ],
    requiredSkills: ['Figma', 'Wireframing', 'Prototyping', 'UI Design', 'User Research'],
    preferredSkills: ['Design Systems'],
    employmentType: 'part_time',
    experienceLevel: 'entry_level',
    experienceMin: 0,
    experienceMax: 1,
    workMode: 'hybrid',
    location: 'Chennai, Tamil Nadu',
    salaryRange: '₹8,000–₹12,000 per month',
    applicationDeadlineMs: new Date('2027-01-25T23:59:59+05:30').getTime(),
    applicationMethod: 'msgi_apply',
    externalApplyUrl: '',
    openings: 2,
    screeningQuestions: ['Share a link or summary of a Figma prototype you designed.'],
    requireResume: true,
  },
];

async function main() {
  assertEmulatorSafety();

  if (!admin.apps.length) {
    admin.initializeApp({ projectId: EXPECTED_PROJECT_ID });
  }
  const db = admin.firestore();

  const alumniMap = new Map();
  let alumniWritten = 0;

  for (const raw of DEMO_ALUMNI) {
    const batchId = `${raw.branchCode}-${raw.admissionYear}-${raw.graduationYear}`;
    const avatarUrl = `https://ui-avatars.com/api/?name=${encodeURIComponent(raw.displayName)}&background=0F2B5B&color=FFFFFF&size=128`;
    const base = {
      uid: raw.id,
      displayName: raw.displayName,
      headline: raw.headline,
      branchCode: raw.branchCode,
      departmentId: raw.departmentId,
      batchId,
      admissionYear: raw.admissionYear,
      graduationYear: raw.graduationYear,
      currentRole: raw.currentRole,
      company: raw.company,
      industry: raw.industry,
      location: raw.location,
      country: raw.country,
      bio: raw.bio,
      experienceSummary: raw.experienceSummary,
      skills: raw.skills,
      isMentor: raw.isMentor,
      mentorTopics: raw.mentorTopics,
      openToInternships: raw.openToInternships,
      contactPermitted: raw.contactPermitted,
      avatarUrl,
      profileActive: true,
    };
    const searchKeywords = buildProfileKeywords(base);
    const docData = {
      ...base,
      searchKeywords,
      updatedAt: FieldValue.serverTimestamp(),
    };
    alumniMap.set(raw.id, docData);
    await db.collection('alumniProfiles').doc(raw.id).set(docData);
    alumniWritten += 1;
  }

  let jobsWritten = 0;
  let jobsSkipped = 0;
  const nowMs = Date.now();
  for (let idx = 0; idx < DEMO_JOBS.length; idx += 1) {
    const job = DEMO_JOBS[idx];
    const jobRef = db.collection('careerJobs').doc(job.jobId);
    const existingSnap = await jobRef.get();
    if (existingSnap.exists) {
      jobsSkipped += 1;
      continue;
    }
    const pub = alumniMap.get(job.publisherUid);
    if (!pub) {
      throw new Error(`Missing publisher ${job.publisherUid} for ${job.jobId}`);
    }
    const publishedAt = Timestamp.fromMillis(nowMs - idx * 3_600_000);
    const searchKeywords = buildJobKeywords(job);
    const deadlineMs =
      typeof job.applicationDeadlineMs === 'number'
        ? job.applicationDeadlineMs
        : nowMs + job.daysUntilDeadline * 86_400_000;
    const docData = {
      jobId: job.jobId,
      publisherUid: job.publisherUid,
      publisherSnapshot: {
        uid: pub.uid,
        displayName: pub.displayName,
        role: 'alumni',
        branchCode: pub.branchCode,
        departmentId: pub.departmentId,
        batchId: pub.batchId,
        headline: pub.headline,
        company: pub.company,
        avatarUrl: pub.avatarUrl,
      },
      companyName: job.companyName,
      companyLogoUrl: '',
      title: job.title,
      description: job.description,
      responsibilities: job.responsibilities,
      qualifications: job.qualifications,
      requiredSkills: job.requiredSkills,
      preferredSkills: job.preferredSkills,
      employmentType: job.employmentType,
      experienceLevel: job.experienceLevel,
      experienceMin: job.experienceMin,
      experienceMax: job.experienceMax,
      workMode: job.workMode,
      location: job.location,
      salaryRange: job.salaryRange,
      applicationDeadlineMs: deadlineMs,
      applicationMethod: job.applicationMethod,
      externalApplyUrl: job.externalApplyUrl,
      openings: job.openings,
      screeningQuestions: job.screeningQuestions,
      requireResume: job.requireResume,
      status: 'published',
      moderationStatus: 'active',
      moderationReason: null,
      moderatedByUid: null,
      applicantCount: 0,
      searchKeywords,
      createdAt: publishedAt,
      updatedAt: publishedAt,
      publishedAt,
      closedAt: null,
    };
    await jobRef.set(docData);
    jobsWritten += 1;
  }

  console.log(
    JSON.stringify({
      ok: true,
      projectId: EXPECTED_PROJECT_ID,
      firestoreEmulatorHost: process.env.FIRESTORE_EMULATOR_HOST,
      alumniWritten,
      jobsWritten,
      jobsSkipped,
    })
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
