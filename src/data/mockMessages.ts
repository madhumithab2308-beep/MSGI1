import { MessageThread } from '../types';
import { MOCK_ALUMNI } from './mockAlumni';

export const MOCK_MESSAGE_THREADS: MessageThread[] = [
  {
    id: 'thread-1',
    alumni: MOCK_ALUMNI[0], // Priya Ramaswamy
    lastMessage: 'Let us connect this Saturday to review your distributed systems paper presentation!',
    lastTimestamp: '10:42 AM',
    unreadCount: 1,
    messages: [
      {
        id: 'm-1',
        senderId: 'alm-1',
        text: 'Hi Madhu! Hope you are doing great at Zoho.',
        timestamp: '10:30 AM',
        isSelf: false,
      },
      {
        id: 'm-2',
        senderId: 'usr-madhu-current',
        text: 'Hey Priya akka! Doing well, working on the new canvas rendering pipeline. Loved your recent research paper on Kubernetes!',
        timestamp: '10:35 AM',
        isSelf: true,
      },
      {
        id: 'm-3',
        senderId: 'alm-1',
        text: 'Thank you! Let us connect this Saturday to review your distributed systems paper presentation!',
        timestamp: '10:42 AM',
        isSelf: false,
      },
    ],
  },
  {
    id: 'thread-2',
    alumni: MOCK_ALUMNI[2], // Ananya Sundaram
    lastMessage: 'Shared the APM interview syllabus with the 4th year student group.',
    lastTimestamp: 'Yesterday',
    unreadCount: 0,
    messages: [
      {
        id: 'm-4',
        senderId: 'alm-3',
        text: 'Hi Madhu, do you have the contact for the MSGI Placement Cell coordinator?',
        timestamp: 'Yesterday, 3:15 PM',
        isSelf: false,
      },
      {
        id: 'm-5',
        senderId: 'usr-madhu-current',
        text: 'Yes! Sent you Prof. Sundararajan’s direct email on WhatsApp as well.',
        timestamp: 'Yesterday, 3:20 PM',
        isSelf: true,
      },
      {
        id: 'm-6',
        senderId: 'alm-3',
        text: 'Shared the APM interview syllabus with the 4th year student group.',
        timestamp: 'Yesterday, 4:00 PM',
        isSelf: false,
      },
    ],
  },
  {
    id: 'thread-3',
    alumni: MOCK_ALUMNI[5], // Vignesh Balaji
    lastMessage: 'Are you attending the Grand Alumni Reunion on Dec 19th?',
    lastTimestamp: '2 days ago',
    unreadCount: 0,
    messages: [
      {
        id: 'm-7',
        senderId: 'alm-6',
        text: 'Hey Madhu, are you attending the Grand Alumni Reunion on Dec 19th?',
        timestamp: 'Nov 17, 2:10 PM',
        isSelf: false,
      },
    ],
  },
];
