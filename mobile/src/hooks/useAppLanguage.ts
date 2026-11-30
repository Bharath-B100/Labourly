import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';

export type SupportedLanguage = 'en' | 'ta' | 'kn' | 'hi';

const LANGUAGE_STORAGE_KEY = 'labourly_app_language_v1';

export interface LanguageInfo {
  code: SupportedLanguage;
  name: string;
  nativeName: string;
  region: string;
}

export const SUPPORTED_LANGUAGES: LanguageInfo[] = [
  {
    code: 'en',
    name: 'English',
    nativeName: 'English',
    region: 'Default',
  },
  {
    code: 'ta',
    name: 'Tamil',
    nativeName: 'தமிழ்',
    region: 'Coimbatore, Chennai & Tamil Nadu',
  },
  {
    code: 'kn',
    name: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
    region: 'Bengaluru & Karnataka',
  },
  {
    code: 'hi',
    name: 'Hindi',
    nativeName: 'हिंदी',
    region: 'National',
  },
];

interface Translations {
  [key: string]: {
    en: string;
    ta: string;
    kn: string;
    hi: string;
  };
}

export const DICTIONARY: Translations = {
  // Navigation Tabs
  tabHome: {
    en: 'Home',
    ta: 'முகப்பு',
    kn: 'ಮುಖಪುಟ',
    hi: 'होम',
  },
  tabWorkers: {
    en: 'Workers',
    ta: 'தொழிலாளர்கள்',
    kn: 'ಕಾರ್ಮಿಕರು',
    hi: 'श्रमिक',
  },
  tabJobs: {
    en: 'Jobs',
    ta: 'வேலைகள்',
    kn: 'ಕೆಲಸಗಳು',
    hi: 'काम',
  },
  tabFindJobs: {
    en: 'Find Jobs',
    ta: 'வேலை தேடு',
    kn: 'ಕೆಲಸ ಹುಡುಕಿ',
    hi: 'काम खोजें',
  },
  tabQuotes: {
    en: 'Quotes',
    ta: 'கூலி விவரம்',
    kn: 'ದರಗಳು',
    hi: 'दाम',
  },
  tabBookings: {
    en: 'Bookings',
    ta: 'முன்பதிவு',
    kn: 'ಬುಕಿಂಗ್',
    hi: 'बुकिंग',
  },
  tabChat: {
    en: 'Chat',
    ta: 'அரட்டை',
    kn: 'ಚಾಟ್',
    hi: 'चैट',
  },
  tabProfile: {
    en: 'Profile',
    ta: 'சுயவிவரம்',
    kn: 'ಪ್ರೊಫೈಲ್',
    hi: 'प्रोफ़ाइल',
  },

  // Intro & Auth
  introSlide1Title: {
    en: 'Reliable people.\nStronger projects.',
    ta: 'நம்பகமான ஆட்கள்.\nவலுவான வேலைகள்.',
    kn: 'ನಂಬಿಕಸ್ಥ ಜನರು.\nಬಲವಾದ ಯೋಜನೆಗಳು.',
    hi: 'भरोसेमंद लोग.\nमज़बूत काम.',
  },
  introWelcomeSub: {
    en: 'Find skilled local workers or get daily work in your district.',
    ta: 'உங்கள் மாவட்டத்தில் திறமையான தொழிலாளர்களைத் தேடுங்கள் அல்லது தினசரி வேலை பெறுங்கள்.',
    kn: 'ನಿಮ್ಮ ಜಿಲ್ಲೆಯಲ್ಲಿ ನುರಿತ ಕಾರ್ಮಿಕರನ್ನು ಹುಡುಕಿ ಅಥವಾ ದಿನದ ಕೆಲಸ ಪಡೆಯಿರಿ.',
    hi: 'अपने जिले में कुशल कारीगर खोजें या रोज़ का काम पाएं।',
  },
  introSlide1Caption: {
    en: 'LOCAL SKILLS. SHARED AMBITION.',
    ta: 'உள்ளூர் திறமைகள். இணைந்த வளர்ச்சி.',
    kn: 'ಸ್ಥಳೀಯ ಕೌಶಲ್ಯಗಳು. ಹಂಚಿದ ಗುರಿ.',
    hi: 'स्थानीय कौशल. साझा लक्ष्य.',
  },
  introSlide2Title: {
    en: 'Your project.\nYour requirements.',
    ta: 'உங்கள் வேலை.\nஉங்கள் தேவைகள்.',
    kn: 'ನಿಮ್ಮ ಯೋಜನೆ.\nನಿಮ್ಮ ಅವಶ್ಯಕತೆಗಳು.',
    hi: 'आपका काम.\nआपकी ज़रूरतें.',
  },
  introSlide2Sub: {
    en: 'Choose a location and schedule. Compare real quotations from eligible workers before you hire.',
    ta: 'இடம் மற்றும் நேரத்தைத் தேர்வு செய்யுங்கள். வேலைக்கு எடுக்கும் முன் தகுதியான தொழிலாளர்களின் கூலி விவரங்களை ஒப்பிடுங்கள்.',
    kn: 'ಸ್ಥಳ ಮತ್ತು ಸಮಯವನ್ನು ಆಯ್ಕೆಮಾಡಿ. ಕೆಲಸಕ್ಕೆ ತೆಗೆದುಕೊಳ್ಳುವ ಮೊದಲು ಅರ್ಹ ಕಾರ್ಮಿಕರ ದರಗಳನ್ನು ಹೋಲಿಸಿ.',
    hi: 'जगह और समय चुनें। काम पर रखने से पहले योग्य कारीगरों के असली कोटेशन की तुलना करें।',
  },
  introSlide2Caption: {
    en: 'A CLEAR PATH FROM JOB TO CREW',
    ta: 'வேலையிலிருந்து குழுவுக்கான தெளிவான வழி',
    kn: 'ಕೆಲಸದಿಂದ ತಂಡಕ್ಕೆ ಸ್ಪಷ್ಟ ದಾರಿ',
    hi: 'काम से टीम तक स्पष्ट रास्ता',
  },
  introSlide3Title: {
    en: 'Build your\nnext opportunity.',
    ta: 'உங்கள் அடுத்த\nவாய்ப்பை உருவாக்குங்கள்.',
    kn: 'ನಿಮ್ಮ ಮುಂದಿನ\nಅವಕಾಶವನ್ನು ನಿರ್ಮಿಸಿ.',
    hi: 'अपना अगला\nअवसर बनाएं.',
  },
  introSlide3Sub: {
    en: 'Work independently or as a team. Set your service areas and manage quotations and bookings in one place.',
    ta: 'தனியாகவோ குழுவாகவோ வேலை செய்யுங்கள். உங்கள் பகுதிகளை அமைத்து கூலி விவரங்களையும் முன்பதிவுகளையும் ஒரே இடத்தில் நிர்வகியுங்கள்.',
    kn: 'ಸ್ವತಂತ್ರವಾಗಿ ಅಥವಾ ತಂಡವಾಗಿ ಕೆಲಸ ಮಾಡಿ. ಸೇವಾ ಪ್ರದೇಶಗಳನ್ನು ಹೊಂದಿಸಿ ಮತ್ತು ದರ ಹಾಗೂ ಬುಕಿಂಗ್‌ಗಳನ್ನು ಒಂದೇ ಕಡೆ ನಿರ್ವಹಿಸಿ.',
    hi: 'अकेले या टीम के साथ काम करें। अपने सेवा क्षेत्र सेट करें और कोटेशन व बुकिंग एक ही जगह संभालें।',
  },
  introSlide3Caption: {
    en: 'FOR CUSTOMERS AND WORKERS',
    ta: 'வாடிக்கையாளர்கள் & தொழிலாளர்களுக்கு',
    kn: 'ಗ್ರಾಹಕರು ಮತ್ತು ಕಾರ್ಮಿಕರಿಗಾಗಿ',
    hi: 'ग्राहकों और कारीगरों के लिए',
  },
  introContinue: {
    en: 'Continue',
    ta: 'தொடர்க',
    kn: 'ಮುಂದುವರಿಸಿ',
    hi: 'आगे बढ़ें',
  },
  introPrevious: {
    en: 'Previous',
    ta: 'முந்தையது',
    kn: 'ಹಿಂದಿನದು',
    hi: 'पिछला',
  },
  introGetStarted: {
    en: 'Get started',
    ta: 'தொடங்குங்கள்',
    kn: 'ಪ್ರಾರಂಭಿಸಿ',
    hi: 'शुरू करें',
  },
  introSkip: {
    en: 'Sign in or skip introduction',
    ta: 'உள்நுழையவும் அல்லது அறிமுகத்தைத் தவிர்க்கவும்',
    kn: 'ಸೈನ್ ಇನ್ ಮಾಡಿ ಅಥವಾ ಪರಿಚಯ ಬಿಡಿ',
    hi: 'साइन इन करें या परिचय छोड़ें',
  },
  loginHelper: {
    en: 'Sign in with Google or your 10-digit mobile number to see jobs and bookings.',
    ta: 'வேலைகள் மற்றும் முன்பதிவுகளைப் பார்க்க Google அல்லது உங்கள் 10 இலக்க மொபைல் எண்ணை உள்ளிடவும்.',
    kn: 'ಕೆಲಸ ಮತ್ತು ಬುಕಿಂಗ್ ನೋಡಲು Google ಅಥವಾ ನಿಮ್ಮ 10 ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯಿಂದ ಲಾಗಿನ್ ಆಗಿ.',
    hi: 'काम और बुकिंग देखने के लिए Google या अपने 10 अंकों के मोबाइल नंबर से लॉगिन करें।',
  },

  // Core Worker & Job Terms
  findJobs: {
    en: 'Find Jobs',
    ta: 'வேலைகளைத் தேடு',
    kn: 'ಕೆಲಸ ಹುಡುಕಿ',
    hi: 'काम खोजें',
  },
  myBookings: {
    en: 'My bookings',
    ta: 'என் முன்பதிவுகள்',
    kn: 'ನನ್ನ ಬುಕಿಂಗ್‌ಗಳು',
    hi: 'मेरी बुकिंग्स',
  },
  myQuotes: {
    en: 'My Quotes',
    ta: 'என் கூலி விவரங்கள்',
    kn: 'ನನ್ನ ದರ ಪಟ್ಟಿ',
    hi: 'मेरे भेजे गए दाम',
  },
  chatAndMessages: {
    en: 'Chat & Messages',
    ta: 'அரட்டை & செய்திகள்',
    kn: 'ಸಂದೇಶಗಳು & ಚಾಟ್',
    hi: 'बातचीत और संदेश',
  },
  serviceAreas: {
    en: 'Service areas and availability',
    ta: 'வேலை செய்யும் பகுதிகள் & கிடைக்கும் நேரம்',
    kn: 'ಸೇವಾ ಪ್ರದೇಶಗಳು & ಲಭ್ಯತೆ',
    hi: 'सेवा क्षेत्र और उपलब्धता',
  },
  perDayWage: {
    en: 'Per Day',
    ta: 'ஒரு நாள் கூலி (Per Day)',
    kn: 'ದಿನದ ಕೂಲಿ (Per Day)',
    hi: 'दैनिक मजदूरी (Per Day)',
  },
  perDaySubtitle: {
    en: 'Daily wage per person',
    ta: 'நாள் ஒன்றுக்கு ஒரு நபருக்கு',
    kn: 'ಪ್ರತಿ ವ್ಯಕ್ತಿಗೆ ದಿನದ ಕೂಲಿ',
    hi: 'प्रति व्यक्ति दैनिक मजदूरी',
  },
  fixedTotal: {
    en: 'Fixed Total',
    ta: 'மொத்த வேலை (Fixed Total)',
    kn: 'ಒಟ್ಟು ಗುತ್ತಿಗೆ (Fixed Total)',
    hi: 'कुल ठेका (Fixed Total)',
  },
  fixedTotalSubtitle: {
    en: 'Lump sum for entire work',
    ta: 'முழு வேலைக்குமான மொத்தத் தொகை',
    kn: 'ಸಂಪೂರ್ಣ ಕೆಲಸಕ್ಕೆ ಒಟ್ಟು ಮೊತ್ತ',
    hi: 'पूरे काम की एकमुश्त राशि',
  },
  perWorkerPerDay: {
    en: 'Per Worker / Day',
    ta: 'ஆட்கள் கூலி / நாள்',
    kn: 'ಕಾರ್ಮಿಕರ ದಿನக்கூಲಿ',
    hi: 'प्रति श्रमिक / दिन',
  },
  voiceNote: {
    en: 'Voice Note',
    ta: 'குரல் பதிவு',
    kn: 'ಧ್ವನಿ ಸಂದೇಶ',
    hi: 'वॉइस नोट',
  },
  recordVoiceNote: {
    en: 'Record Voice Note',
    ta: 'குரல் பதிவு செய்',
    kn: 'ಧ್ವನಿ ರೆಕಾರ್ಡ್ ಮಾಡಿ',
    hi: 'वॉइस रिकॉर्ड करें',
  },
  voiceNoteAttached: {
    en: 'Voice note attached',
    ta: 'குரல் பதிவு இணைக்கப்பட்டது',
    kn: 'ಧ್ವನಿ ಸಂದೇಶ ಲಗತ್ತಿಸಲಾಗಿದೆ',
    hi: 'वॉइस नोट संलग्न किया गया',
  },
  listenToJob: {
    en: 'Listen to Job',
    ta: 'குரலில் கேளுங்கள்',
    kn: 'ಕೆಲಸದ ವಿವರ ಆಲಿಸಿ',
    hi: 'काम का विवरण सुनें',
  },
  paymentGuaranteed: {
    en: 'Agreed Wage Recorded · Direct Settlement',
    ta: 'ஒப்புக்கொண்ட கூலி பதிவு செய்யப்பட்டது',
    kn: 'ಒಪ್ಪಿದ ಕೂಲಿ ದಾಖಲಾಗಿದೆ',
    hi: 'तय मजदूरी ऐप में दर्ज',
  },
  sendQuote: {
    en: 'Send Quote',
    ta: 'கூலி விவரம் அனுப்பு (Send Quote)',
    kn: 'ದರ ಕಳುಹಿಸಿ (Send Quote)',
    hi: 'दाम भेजें (Send Quote)',
  },
  updateQuote: {
    en: 'Update Quote',
    ta: 'கூலி விவரம் மாற்று (Update Quote)',
    kn: 'ದರ ಬದಲಾಯಿಸಿ (Update Quote)',
    hi: 'दाम अपडेट करें (Update Quote)',
  },
  toolsReadyChip: {
    en: '🛠️ All tools ready',
    ta: '🛠️ என்னிடம் அனைத்து கருவிகளும் உள்ளன',
    kn: '🛠️ ಎಲ್ಲಾ ಉಪಕರಣಗಳು ಸಿದ್ಧವಾಗಿವೆ',
    hi: '🛠️ मेरे पास सभी औजार तैयार हैं',
  },
  helperChip: {
    en: '👥 Coming with helper',
    ta: '👥 உதவியாளருடன் வருகிறேன்',
    kn: '👥 ಸಹಾಯಕರೊಂದಿಗೆ ಬರುತ್ತೇನೆ',
    hi: '👥 हेल्पर के साथ आऊंगा',
  },
  earlyMorningChip: {
    en: '⏰ Will arrive at 8:00 AM',
    ta: '⏰ நாளை காலை 8:00 மணிக்கு வருவேன்',
    kn: '⏰ ನಾಳೆ ಬೆಳಗ್ಗೆ 8:00 ಕ್ಕೆ ಬರುತ್ತೇನೆ',
    hi: '⏰ कल सुबह 8:00 बजे आऊंगा',
  },
  siteInspectionChip: {
    en: '🪵 Ready to inspect site & begin',
    ta: '🪵 இடத்தை நேரில் பார்த்து வேலை தொடங்குவேன்',
    kn: '🪵 ಸ್ಥಳ ಪರಿಶೀಲಿಸಿ ಕೆಲಸ ಪ್ರಾರಂಭಿಸುತ್ತೇನೆ',
    hi: '🪵 काम देखकर तुरंत शुरू कर दूंगा',
  },

  // Quote statuses
  quoteWaiting: {
    en: 'Waiting for customer reply',
    ta: 'வாடிக்கையாளர் பதிலுக்காக காத்திருக்கிறது',
    kn: 'ಗ್ರಾಹಕರ ಉತ್ತರಕ್ಕಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ',
    hi: 'ग्राहक के जवाब का इंतज़ार है',
  },
  quoteAccepted: {
    en: 'Accepted! Tap to view booking',
    ta: 'ஏற்கப்பட்டது! முன்பதிவைப் பார்க்கவும்',
    kn: 'ಒಪ್ಪಿಕೊಳ್ಳಲಾಗಿದೆ! ಬುಕಿಂಗ್ ನೋಡಿ',
    hi: 'मंजूर! बुकिंग देखने के लिए टैप करें',
  },
  quoteRejected: {
    en: 'Not selected for this job',
    ta: 'இந்த வேலைக்கு தேர்ந்தெடுக்கப்படவில்லை',
    kn: 'ಈ ಕೆಲಸಕ್ಕೆ ಆಯ್ಕೆಯಾಗಿಲ್ಲ',
    hi: 'इस काम के लिए चयन नहीं हुआ',
  },
  quoteWithdrawn: {
    en: 'Withdrawn by you',
    ta: 'நீங்கள் திரும்பப் பெற்றீர்கள்',
    kn: 'ನೀವು ಹಿಂಪಡೆದಿದ್ದೀರಿ',
    hi: 'आपके द्वारा वापस लिया गया',
  },

  // Maps & Booking Progress
  openMaps: {
    en: 'Open Directions in Google Maps',
    ta: 'Google Maps வழி பார்க்க (Get Directions)',
    kn: 'Google Maps ನಲ್ಲಿ ದಾರಿ ನೋಡಿ',
    hi: 'Google Maps में रास्ता देखें',
  },
  stepBooked: {
    en: 'Booked',
    ta: 'முன்பதிவு',
    kn: 'ಬುಕ್ ಆಗಿದೆ',
    hi: 'बुक हुआ',
  },
  stepConfirmed: {
    en: 'Confirmed',
    ta: 'உறுதி',
    kn: 'ದೃಢೀಕೃತ',
    hi: 'कन्फर्म',
  },
  stepWorking: {
    en: 'Working',
    ta: 'வேலை நடக்கிறது',
    kn: 'ಕೆಲಸ ನಡೆಯುತ್ತಿದೆ',
    hi: 'काम चालू',
  },
  stepDone: {
    en: 'Completed',
    ta: 'முடிந்தது',
    kn: 'ಪೂರ್ಣಗೊಂಡಿದೆ',
    hi: 'पूरा हुआ',
  },

  // Offline / Slow Network
  networkSlowTitle: {
    en: 'Weak signal or offline',
    ta: 'இணைய இணைப்பு மெதுவாக உள்ளது',
    kn: 'ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕ ನಿಧಾನವಾಗಿದೆ',
    hi: 'नेटवर्क धीमा है या बंद है',
  },
  networkSlowBody: {
    en: 'Check your mobile data or step into open air, then tap Retry.',
    ta: 'மொபைல் டேட்டாவைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.',
    kn: 'ಮೊಬೈಲ್ ಡೇಟಾ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    hi: 'मोबाइल डेटा जांचें और फिर से प्रयास करें।',
  },

  // Worker Availability, Earnings & Share
  availableToday: {
    en: 'Available for Work',
    ta: 'இன்று வேலைக்குத் தயார்',
    kn: 'ಇಂದು ಕೆಲಸಕ್ಕೆ ಸಿದ್ಧ',
    hi: 'आज काम के लिए तैयार',
  },
  busyToday: {
    en: 'Busy Today',
    ta: 'இன்று வேலை உள்ளது (பிஸி)',
    kn: 'ಇಂದು ಬಿಡುವಿಲ್ಲ (ಬ್ಯುಸಿ)',
    hi: 'आज व्यस्त हूँ',
  },
  myEarnings: {
    en: 'My Earnings Notebook',
    ta: 'என் வருமானக் கணக்கு',
    kn: 'ನನ್ನ ಆದಾಯ ಪುಸ್ತಕ',
    hi: 'मेरी कमाई खाता',
  },
  jobsCompleted: {
    en: 'Jobs Done',
    ta: 'முடிந்த வேலைகள்',
    kn: 'ಮುಗಿದ ಕೆಲಸಗಳು',
    hi: 'पूरे काम',
  },
  activeJobs: {
    en: 'Active Jobs',
    ta: 'நடக்கும் வேலைகள்',
    kn: 'ಸಕ್ರಿಯ ಕೆಲಸಗಳು',
    hi: 'चालू काम',
  },
  totalEarned: {
    en: 'Total Earned',
    ta: 'மொத்த வருமானம்',
    kn: 'ಒಟ್ಟು ಆದಾಯ',
    hi: 'कुल कमाई',
  },
  shareWorkerCard: {
    en: 'Share My Worker Card',
    ta: 'என் விவரத்தை WhatsApp-ல் பகிர்',
    kn: 'ನನ್ನ ಕಾರ್ಡ್ WhatsApp ನಲ್ಲಿ ಹಂಚಿ',
    hi: 'अपना कार्ड WhatsApp पर शेयर करें',
  },
  startWorkHint: {
    en: 'Tap when you reach the site & begin work',
    ta: '🔨 வேலை இடத்திற்கு வந்து வேலையைத் தொடங்கும் போது அழுத்தவும்',
    kn: '🔨 ಕೆಲಸದ ಸ್ಥಳಕ್ಕೆ ಬಂದು ಕೆಲಸ ಪ್ರಾರಂಭಿಸಿದಾಗ ಒತ್ತಿರಿ',
    hi: '🔨 काम की जगह पहुँचकर काम शुरू करने पर दबाएँ',
  },
  finishWorkHint: {
    en: 'Tap when all work is finished & checked',
    ta: '✅ முழு வேலையும் முடிந்ததும் அழுத்தவும்',
    kn: '✅ ಸಂಪೂರ್ಣ ಕೆಲಸ ಮುಗಿದ ನಂತರ ಒತ್ತಿರಿ',
    hi: '✅ पूरा काम खत्म होने पर दबाएँ',
  },
  callCustomer: {
    en: 'Call Customer',
    ta: 'வாடிக்கையாளரை அழை (Call)',
    kn: 'ಗ್ರಾಹಕರಿಗೆ ಕರೆ ಮಾಡಿ',
    hi: 'ग्राहक को कॉल करें',
  },
  callWorker: {
    en: 'Call Worker',
    ta: 'தொழிலாளரை அழை (Call)',
    kn: 'ಕಾರ್ಮಿಕರಿಗೆ ಕರೆ ಮಾಡಿ',
    hi: 'कारीगर को कॉल करें',
  },
  bookAgain: {
    en: 'Book Again',
    ta: 'மீண்டும் முன்பதிவு செய்',
    kn: 'ಮತ್ತೆ ಬುಕ್ ಮಾಡಿ',
    hi: 'दोबारा बुक करें',
  },
  shareReceipt: {
    en: 'Share Receipt',
    ta: 'ரசீதைப் பகிர்',
    kn: 'ರಸೀದಿ ಹಂಚಿ',
    hi: 'रसीद शेयर करें',
  },
  reportIssue: {
    en: 'Report Issue',
    ta: 'புகார் செய்',
    kn: 'ಸಮಸ್ಯೆ ತಿಳಿಸಿ',
    hi: 'समस्या बताएं',
  },
  inviteToJob: {
    en: 'Invite to Open Job',
    ta: 'வேலைக்கு அழைப்பிதழ் அனுப்பு',
    kn: 'ಕೆಲಸಕ್ಕೆ ಆಹ್ವಾನಿಸಿ',
    hi: 'काम के लिए बुलाएँ',
  },
  quotesReceived: {
    en: 'quotes received',
    ta: 'கூலி விவரங்கள் வந்துள்ளன',
    kn: 'ದರಗಳು ಬಂದಿವೆ',
    hi: 'कोटेशन मिले',
  },
  myRating: {
    en: 'My Customer Rating',
    ta: 'என் வாடிக்கையாளர் மதிப்பீடு',
    kn: 'ನನ್ನ ಗ್ರಾಹಕರ ರೇಟಿಂಗ್',
    hi: 'मेरी ग्राहक रेटिंग',
  },
  profileReview: {
    en: 'Profile Review Status',
    ta: 'சுயவிவர சரிபார்ப்பு நிலை',
    kn: 'ಪ್ರೊಫೈಲ್ ಪರಿಶೀಲನೆ ಸ್ಥಿತಿ',
    hi: 'प्रोफ़ाइल समीक्षा स्थिति',
  },
  requestReview: {
    en: 'Request Admin Review',
    ta: 'சரிபார்ப்புக்கு விண்ணப்பி',
    kn: 'ಪರಿಶೀಲನೆಗೆ ವಿನಂತಿಸಿ',
    hi: 'समीक्षा का अनुरोध करें',
  },

  // Phase 1: Wage Guarantee & Payments
  wageProtected: {
    en: 'Wage Protected Escrow',
    ta: 'கூலி பாதுகாப்பு திட்டம்', // [REVIEW_TA]
    kn: 'ಕೂಲಿ ಸುರಕ್ಷತೆ ಎಸ್ಕ್ರೋ',
    hi: 'मजदूरी सुरक्षा एस्क्रो',
  },
  payViaUpi: {
    en: 'Pay Safely via UPI',
    ta: 'UPI மூலம் பாதுகாப்பாக செலுத்தவும்', // [REVIEW_TA]
    kn: 'UPI ಮೂಲಕ ಸುರಕ್ಷಿತವಾಗಿ ಪಾವತಿಸಿ',
    hi: 'UPI से सुरक्षित भुगतान करें',
  },
  platformFeeLabel: {
    en: 'Labourly Service Fee',
    ta: 'சேவை கட்டணம்', // [REVIEW_TA]
    kn: 'ಸೇವಾ ಶುಲ್ಕ',
    hi: 'सेवा शुल्क',
  },
  repeatDiscountTag: {
    en: 'Repeat Crew Rate (3%)',
    ta: 'மீண்டும் பணி தள்ளுபடி (3%)', // [REVIEW_TA]
    kn: 'ಮರು ಬುಕಿಂಗ್ ದರ (3%)',
    hi: 'रिपीट बुकिंग शुल्क (3%)',
  },
  heldInEscrow: {
    en: 'Held in Escrow',
    ta: 'பாதுகாப்பில் உள்ள தொகை', // [REVIEW_TA]
    kn: 'ಎಸ್ಕ್ರೋದಲ್ಲಿ ಹಿಡಿದ ಹಣ',
    hi: 'एस्क्रो में सुरक्षित राशि',
  },
  releasedToWorker: {
    en: 'Released Wages',
    ta: 'விடுவிக்கப்பட்ட கூலி', // [REVIEW_TA]
    kn: 'ಬಿಡುಗಡೆಯಾದ ಕೂಲಿ',
    hi: 'जारी की गई मजदूरी',
  },
  autoReleaseHint: {
    en: 'Releases automatically after both confirm attendance or 24h post log.',
    ta: 'வருகை உறுதிப்படுத்தியதும் அல்லது 24 மணி நேரத்தில் கூலி விடுவிக்கப்படும்.', // [REVIEW_TA]
    kn: 'ಹಾಜರಾತಿ ದೃಢೀಕರಿಸಿದ ನಂತರ ಅಥವಾ 24 ಗಂಟೆಗಳಲ್ಲಿ ಕೂಲಿ ಬಿಡುಗಡೆಯಾಗುತ್ತದೆ.',
    hi: 'हाज़िरी पुष्टि या 24 घंटे बाद मजदूरी अपने आप जारी हो जाएगी।',
  },
  upiPayoutAccount: {
    en: 'UPI Payout Account',
    ta: 'கூலி பெறும் UPI கணக்கு', // [REVIEW_TA]
    kn: 'UPI ಪಾವತಿ ಖಾತೆ',
    hi: 'मजदूरी पाने का UPI खाता',
  },

  // Phase 2: Disputes & Rework Guarantee
  reportWorkIssue: {
    en: 'Work Issue / Request Rework',
    ta: 'வேலை குறை / மறுவேலை கோரிக்கை', // [REVIEW_TA]
    kn: 'ಕೆಲಸದ ಸಮಸ್ಯೆ / ಮರುಕೆಲಸ ವಿನಂತಿ',
    hi: 'काम की समस्या / दोबारा काम का अनुरोध',
  },
  offerFreeRework: {
    en: 'Offer Free Rework',
    ta: 'இலவச மறுவேலை வழங்கு', // [REVIEW_TA]
    kn: 'ಉಚಿತ ಮರುಕೆಲಸ ನೀಡಿ',
    hi: 'मुफ़्त दोबारा काम का प्रस्ताव दें',
  },
  uploadSitePhoto: {
    en: 'Upload Site Photo',
    ta: 'பணி புகைப்படம் பதிவேற்று', // [REVIEW_TA]
    kn: 'ಕೆಲಸದ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ',
    hi: 'साइट की फोटो अपलोड करें',
  },
  escrowPausedForDispute: {
    en: 'Remaining wage held safely while issue is reviewed.',
    ta: 'பிரச்சினை சரிபார்க்கப்படும் வரை மீதமுள்ள கூலி பாதுகாப்பாக நிறுத்தப்பட்டுள்ளது.', // [REVIEW_TA]
    kn: 'ಸಮಸ್ಯೆ ಪರಿಶೀಲಿಸುವವರೆಗೆ ಉಳಿದ ಕೂಲಿಯನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಹಿಡಿದಿಡಲಾಗಿದೆ.',
    hi: 'समस्या की जांच पूरी होने तक बची मजदूरी सुरक्षित रोकी गई है।',
  },
  submitDispute: {
    en: 'Submit Issue & Pause Payout',
    ta: 'புகார் சமர்ப்பித்து கூலியை நிறுத்து', // [REVIEW_TA]
    kn: 'ದೂರು ಸಲ್ಲಿಸಿ ಪಾವತಿ ನಿಲ್ಲಿಸಿ',
    hi: 'शिकायत दर्ज करें और भुगतान रोकें',
  },
  sendWorkerResponse: {
    en: 'Submit Response & Evidence',
    ta: 'பதில் மற்றும் ஆதாரத்தை அனுப்பு', // [REVIEW_TA]
    kn: 'ಉತ್ತರ ಮತ್ತು ಸಾಕ್ಷ್ಯ ಸಲ್ಲಿಸಿ',
    hi: 'जवाब और सबूत भेजें',
  },

  // Phase 3: Verified Work Passport
  workPassport: {
    en: 'Verified Work Passport',
    ta: 'சரிபார்க்கப்பட்ட பணி பாஸ்போர்ட்', // [REVIEW_TA]
    kn: 'ಪರಿಶೀಲಿತ ಕೆಲಸದ ಪಾಸ್‌ಪೋರ್ಟ್',
    hi: 'सत्यापित कार्य पासपोर्ट',
  },
  verifiedDaysLabel: {
    en: 'Verified Days',
    ta: 'சரிபார்க்கப்பட்ட நாட்கள்', // [REVIEW_TA]
    kn: 'ಪರಿಶೀಲಿತ ದಿನಗಳು',
    hi: 'सत्यापित दिन',
  },
  completionRateLabel: {
    en: 'Completion Rate',
    ta: 'பணி நிறைவு விகிதம்', // [REVIEW_TA]
    kn: 'ಕೆಲಸ ಪೂರ್ಣ ಪ್ರಮಾಣ',
    hi: 'कार्य पूर्णता दर',
  },
  repeatCustomersLabel: {
    en: 'Repeat Customers',
    ta: 'மீண்டும் அழைத்த வாடிக்கையாளர்கள்', // [REVIEW_TA]
    kn: 'ಮರು ಗ್ರಾಹಕರು',
    hi: 'दोबारा बुलाने वाले ग्राहक',
  },
  shareQrPassport: {
    en: 'Public QR Work Card',
    ta: 'QR பணி அடையாள அட்டை', // [REVIEW_TA]
    kn: 'QR ಕೆಲಸದ ಕಾರ್ಡ್',
    hi: 'QR कार्य पहचान पत्र',
  },
  hideEarningsPrivacy: {
    en: 'Show Earnings on Public Link',
    ta: 'பொது இணைப்பில் வருமானத்தை காட்டு', // [REVIEW_TA]
    kn: 'ಸಾರ್ವಜನಿಕ ಲಿಂಕ್‌ನಲ್ಲಿ ಗಳಿಕೆ ತೋರಿಸಿ',
    hi: 'सार्वजनिक लिंक पर कमाई दिखाएं',
  },
  passportGoldTier: {
    en: 'Gold Work Passport',
    ta: 'தங்கப் பணி பாஸ்போர்ட்', // [REVIEW_TA]
    kn: 'ಗೋಲ್ಡ್ ವರ್ಕ್ ಪಾಸ್‌ಪೋರ್ಟ್',
    hi: 'गोल्ड वर्क पासपोर्ट',
  },
  passportSilverTier: {
    en: 'Silver Work Passport',
    ta: 'வெள்ளிப் பணி பாஸ்போர்ட்', // [REVIEW_TA]
    kn: 'ಸಿಲ್ವರ್ ವರ್ಕ್ ಪಾಸ್‌ಪೋರ್ಟ್',
    hi: 'सिल्वर वर्क पासपोर्ट',
  },

  // Phase 4: My Crew & 1-Tap Rehire
  myCrewTab: {
    en: 'My Crew',
    ta: 'என் குழு', // [REVIEW_TA]
    kn: 'ನನ್ನ ತಂಡ',
    hi: 'मेरी टीम',
  },
  rehireOneTap: {
    en: 'Rehire in 1 Tap',
    ta: '1-தட்டலில் மீண்டும் அழை', // [REVIEW_TA]
    kn: '1-ಟ್ಯಾಪ್ ಮರು ನೇಮಕ',
    hi: '1-टैप में फिर से बुलाएं',
  },
  repeatRateBadge: {
    en: '3% Repeat Booking Rate Applied',
    ta: '3% மீண்டும் பணி கட்டண தள்ளுபடி', // [REVIEW_TA]
    kn: '3% ಮರು ಬುಕಿಂಗ್ ದರ ಅನ್ವಯಿಸಲಾಗಿದೆ',
    hi: '3% रिपीट बुकिंग शुल्क लागू',
  },
  regularCustomersTitle: {
    en: 'Regular Customers',
    ta: 'நிரந்தர வாடிக்கையாளர்கள்', // [REVIEW_TA]
    kn: 'ನಿಯಮಿತ ಗ್ರಾಹಕರು',
    hi: 'नियमित ग्राहक',
  },
  lastWorkedPrefix: {
    en: 'Last worked',
    ta: 'கடைசி பணி', // [REVIEW_TA]
    kn: 'ಕೊನೆಯ ಕೆಲಸ',
    hi: 'आखिरी काम',
  },
  sendDirectInvite: {
    en: 'Send Direct Offer',
    ta: 'நேரடி அழைப்பு அனுப்பு', // [REVIEW_TA]
    kn: 'ನೇರ ಆಹ್ವಾನ ಕಳುಹಿಸಿ',
    hi: 'सीधा काम भेजें',
  },

  // Phase 5: Crew Lead (Mestri Teams & Transparent Splits)
  crewTeamTitle: {
    en: 'Crew Team & Splits (Mestri)',
    ta: 'மேஸ்திரி குழு & கூலி பகிர்வு', // [REVIEW_TA]
    kn: 'ಮೇಸ್ತ್ರಿ ತಂಡ ಮತ್ತು ಕೂಲಿ ಹಂಚಿಕೆ',
    hi: 'मेस्त्री टीम और मजदूरी बंटवारा',
  },
  crewBidToggle: {
    en: 'Bid as Crew Team',
    ta: 'குழுவாக வேலை எடு', // [REVIEW_TA]
    kn: 'ತಂಡವಾಗಿ ಬಿಡ್ ಮಾಡಿ',
    hi: 'टीम के साथ बोली लगाएं',
  },
  inviteHelperPhone: {
    en: 'Helper mobile number',
    ta: 'உதவியாளர் மொபைல் எண்', // [REVIEW_TA]
    kn: 'ಸಹಾಯಕರ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
    hi: 'हेल्पर का मोबाइल नंबर',
  },
  acceptCrewInvite: {
    en: 'Join Crew Team',
    ta: 'குழுவில் சேர்', // [REVIEW_TA]
    kn: 'ತಂಡ ಸೇರಿ',
    hi: 'टीम में जुड़ें',
  },
  declineCrewInvite: {
    en: 'Decline',
    ta: 'வேண்டாம்', // [REVIEW_TA]
    kn: 'ಬೇಡ',
    hi: 'मना करें',
  },
  wageSplitLabel: {
    en: 'Transparent Wage Split',
    ta: 'வெளிப்படையான கூலி பங்கு', // [REVIEW_TA]
    kn: 'ಪಾರದರ್ಶಕ ಕೂಲಿ ಪಾಲು',
    hi: 'पारदर्शी मजदूरी हिस्सा',
  },
  myCrewEarnings: {
    en: 'My Earnings from Mestri Teams',
    ta: 'மேஸ்திரி குழு வேலை வருமானம்', // [REVIEW_TA]
    kn: 'ಮೇಸ್ತ್ರಿ ತಂಡದ ಕೆಲಸದ ಗಳಿಕೆ',
    hi: 'मेस्त्री टीम काम की कमाई',
  },
  markCrewAttendance: {
    en: 'Member Attendance',
    ta: 'உறுப்பினர் வருகை பதிவு', // [REVIEW_TA]
    kn: 'ಸದಸ್ಯರ ಹಾಜರಾತಿ',
    hi: 'सदस्य उपस्थिति',
  },

  // Phase 6: Voice-first, Tamil-first UX & WhatsApp Notifications
  voiceSearchBtn: {
    en: 'Search by Voice',
    ta: 'குரலில் தேடு', // [REVIEW_TA]
    kn: 'ಧ್ವನಿಯ ಮೂಲಕ ಹುಡುಕಿ',
    hi: 'आवाज़ से खोजें',
  },
  voiceSearchPrompt: {
    en: 'Speak trade and city (e.g. Coimbatore Electrician)',
    ta: 'வேலை & ஊர் பெயரைச் சொல்லுங்கள் (எ.கா. கோவை எலெக்ட்ரீஷியன்)', // [REVIEW_TA]
    kn: 'ಕೆಲಸ ಮತ್ತು ನಗರದ ಹೆಸರನ್ನು ಹೇಳಿ',
    hi: 'काम और शहर का नाम बोलें',
  },
  voiceQuickPickHeading: {
    en: 'Simple Tamil Voice & Icon Search',
    ta: 'எளிய தமிழ் குரல் & சின்னத் தேடல்', // [REVIEW_TA]
    kn: 'ಸರಳ ಧ್ವನಿ ಮತ್ತು ಐಕಾನ್ ಹುಡುಕಾಟ',
    hi: 'सरल आवाज़ और आइकन खोज',
  },
  voiceReadAloud: {
    en: 'Listen',
    ta: 'சத்தமாகக் கேள்', // [REVIEW_TA]
    kn: 'ಕೇಳಿ',
    hi: 'सुनें',
  },
  voiceStopAudio: {
    en: 'Stop Audio',
    ta: 'ஒலியை நிறுத்து', // [REVIEW_TA]
    kn: 'ಧ್ವನಿ ನಿಲ್ಲಿಸಿ',
    hi: 'आवाज़ रोकें',
  },
  voiceTradeElectrician: {
    en: 'Electrician',
    ta: 'எலெக்ட்ரீஷியன் ⚡', // [REVIEW_TA]
    kn: 'ಎಲೆಕ್ಟ್ರಿಷಿಯನ್ ⚡',
    hi: 'इलेक्ट्रीशियन ⚡',
  },
  voiceTradeCarpenter: {
    en: 'Carpenter',
    ta: 'தச்சர் 🪚', // [REVIEW_TA]
    kn: 'ಬಡಗಿ 🪚',
    hi: 'बढ़ई 🪚',
  },
  voiceNoteRecord: {
    en: 'Add Voice Job Note',
    ta: 'குரலில் வேலை விளக்கம் சேர்', // [REVIEW_TA]
    kn: 'ಕೆಲಸದ ಧ್ವನಿ ಟಿಪ್ಪಣಿ ಸೇರಿಸಿ',
    hi: 'काम का वॉइस नोट जोड़ें',
  },
  whatsappAlertsTitle: {
    en: 'WhatsApp Job & Wage Alerts',
    ta: 'WhatsApp வேலை & கூலி தகவல்', // [REVIEW_TA]
    kn: 'WhatsApp ಕೆಲಸ ಮತ್ತು ಕೂಲಿ ಮಾಹಿತಿ',
    hi: 'WhatsApp काम और मजदूरी अलर्ट',
  },
  whatsappOptInToggle: {
    en: 'Receive booking & wage alerts on WhatsApp',
    ta: 'முன்பதிவு & கூலி விவரங்களை WhatsApp-ல் பெறு', // [REVIEW_TA]
    kn: 'ಬುಕಿಂಗ್ ಮತ್ತು ಕೂಲಿ ಮಾಹಿತಿ WhatsApp ನಲ್ಲಿ ಪಡೆಯಿರಿ',
    hi: 'बुकिंग और मजदूरी अपडेट WhatsApp पर पाएं',
  },
  whatsappOptInOff: {
    en: 'WhatsApp alerts paused (In-App & Push active)',
    ta: 'WhatsApp நிறுத்தப்பட்டுள்ளது (ஆப் அறிவிப்பு உண்டு)', // [REVIEW_TA]
    kn: 'WhatsApp ನಿಲ್ಲಿಸಲಾಗಿದೆ (ಆ್ಯಪ್ ಸೂಚನೆ ಚಾಲನೆಯಲ್ಲಿದೆ)',
    hi: 'WhatsApp बंद है (ऐप सूचना चालू है)',
  },
  wageProtectedCompact: {
    en: 'Wage Protected',
    ta: 'கூலி பாதுகாக்கப்பட்டது', // [REVIEW_TA]
    kn: 'ಕೂಲಿ ಸುರಕ್ಷಿತವಾಗಿದೆ',
    hi: 'मजदूरी सुरक्षित है',
  },
  confirmTodayWorkBtn: {
    en: "Confirm Today's Work",
    ta: 'இன்றைய வருகையை உறுதிப்படுத்து', // [REVIEW_TA]
    kn: 'ಇಂದಿನ ಹಾಜರಾತಿ ದೃಢೀಕರಿಸಿ',
    hi: 'आज की हाज़िरी पक्की करें',
  },
  pendingRefundRetry: {
    en: 'Refund Retrying Automatically',
    ta: 'பணம் திருப்பும் செயல்முறை தொடர்கிறது', // [REVIEW_TA]
    kn: 'ಹಣ ಮರುಪಾವತಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಮುಂದುವರಿಯುತ್ತಿದೆ',
    hi: 'रिफंड अपने आप दोबारा प्रयास हो रहा है',
  },
};

function isSupportedLanguage(val: unknown): val is SupportedLanguage {
  return val === 'en' || val === 'ta' || val === 'kn' || val === 'hi';
}

interface AppLanguageStore {
  language: SupportedLanguage;
  hydrated: boolean;
  setLanguage: (lang: SupportedLanguage) => void;
  hydrateLanguage: () => Promise<void>;
  t: (key: keyof typeof DICTIONARY, fallback?: string) => string;
}

export const useAppLanguage = create<AppLanguageStore>((set, get) => ({
  language: 'en',
  hydrated: false,
  setLanguage: (lang) => {
    set({ language: lang });
    try {
      if (typeof SecureStore?.setItemAsync === 'function') {
        void SecureStore.setItemAsync(LANGUAGE_STORAGE_KEY, lang).catch(
          () => {},
        );
      }
    } catch {
      // ignore in environments without SecureStore
    }
  },
  hydrateLanguage: async () => {
    if (get().hydrated) return;
    try {
      if (typeof SecureStore?.getItemAsync === 'function') {
        const stored = await SecureStore.getItemAsync(LANGUAGE_STORAGE_KEY);
        if (isSupportedLanguage(stored)) {
          set({ language: stored, hydrated: true });
          return;
        }
      }
    } catch {
      // safe fallback
    }
    set({ hydrated: true });
  },
  t: (key, fallback) => {
    const current = get().language;
    const entry = DICTIONARY[key as string];
    if (entry && entry[current]) {
      return entry[current];
    }
    return fallback ?? (entry ? entry.en : String(key));
  },
}));
