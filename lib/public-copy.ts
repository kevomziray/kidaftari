/** Public-site copy shared by landing, authentication, recovery and server actions. */

export type PublicLocale = "sw" | "en";
export const PUBLIC_LOCALE_COOKIE = "kredoo_lang";

/** Swahili is the default for anyone without a saved choice. */
export function resolvePublicLocale(value: unknown): PublicLocale {
  return typeof value === "string" && value.trim().toLowerCase() === "en" ? "en" : "sw";
}

export function otherLocale(locale: PublicLocale): PublicLocale {
  return locale === "sw" ? "en" : "sw";
}

export type AuthCopy = {
  switchLabel: string;
  switchAria: string;
  passwordShow: string;
  passwordHide: string;
  login: {
    title: string;
    heading: string;
    subtitle: string;
    identifierLabel: string;
    identifierPlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    submit: string;
    pending: string;
    newHere: string;
    createAccount: string;
    forgot: string;
    resetSuccess: string;
  };
  signIn: { title: string; heading: string; subtitle: string };
  register: {
    title: string;
    heading: string;
    subtitle: string;
    nameLabel: string;
    namePlaceholder: string;
    businessLabel: string;
    businessPlaceholder: string;
    phoneLabel: string;
    phonePlaceholder: string;
    phoneHint: string;
    phoneInvalid: string;
    differentPhone: string;
    businessPhoneLabel: string;
    businessPhonePlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    submit: string;
    pending: string;
    haveAccount: string;
    signIn: string;
    benefitsTitle: string;
    benefitCustomers: (limit: number) => string;
    benefitUsers: (limit: number) => string;
    benefitTrialSms: (count: number) => string;
    planChosen: (name: string) => string;
    planNextStep: (name: string) => string;
    planFreeChosen: string;
    planFreeNext: string;
  };
  forgot: {
    title: string;
    heading: string;
    subtitle: string;
    identifierLabel: string;
    identifierPlaceholder: string;
    submit: string;
    pending: string;
    gotCode: string;
    enterCode: string;
    remembered: string;
    signIn: string;
  };
  reset: {
    title: string;
    heading: string;
    subtitle: string;
    identifierLabel: string;
    identifierPlaceholder: string;
    codeLabel: string;
    codePlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    submit: string;
    pending: string;
    expired: string;
    resend: string;
  };
  accessDenied: {
    heading: string;
    body: string;
    back: string;
    signOut: string;
  };
  messages: {
    genericError: string;
    tooManyAttempts: (seconds: number) => string;
    tooManyPleaseWait: (seconds: number) => string;
    incorrectCredentials: string;
    registerDuplicate: string;
    registerFailed: string;
    signInUnavailable: string;
    formBlocked: string;
    resetNoPhone: string;
    resetCodeSent: string;
    resetCouldNotSend: string;
    resetCodeLocked: string;
    resetCodeExpired: string;
    resetCodeIncorrect: string;
    resetFailed: string;
  };
};

const SW: AuthCopy = {
  switchLabel: "English",
  switchAria: "Badilisha lugha kuwa Kiingereza",
  passwordShow: "Onyesha neno la siri",
  passwordHide: "Ficha neno la siri",
  login: {
    title: "Ingia",
    heading: "Karibu tena",
    subtitle: "Ingia kwenye daftari lako la deni la KREDOO.",
    identifierLabel: "Namba ya simu au barua pepe",
    identifierPlaceholder: "0712 345 678 au wewe@mfano.com",
    passwordLabel: "Neno la siri",
    passwordPlaceholder: "Neno lako la siri",
    submit: "Ingia",
    pending: "Inaingia...",
    newHere: "Mgeni kwenye KREDOO?",
    createAccount: "Unda akaunti yako",
    forgot: "Umesahau neno la siri?",
    resetSuccess: "Neno la siri limebadilishwa. Ingia na neno jipya.",
  },
  signIn: {
    title: "Ingia",
    heading: "Karibu tena",
    subtitle: "Ingia kuona wateja wanaokudai na kiasi wanachodaiwa.",
  },
  register: {
    title: "Unda akaunti yako",
    heading: "Anza daftari lako la deni",
    subtitle: "Weka biashara yako kwenye mfumo kwa dakika moja. Ujuzi wa uhasibu hauhitajiki.",
    nameLabel: "Jina lako kamili",
    namePlaceholder: "mf. Asha Mussa",
    businessLabel: "Jina la biashara",
    businessPlaceholder: "mf. Duka la Asha General Store",
    phoneLabel: "Namba ya simu",
    phonePlaceholder: "0712 345 678",
    phoneHint: "Tumia 0712 345 678, 255712345678 au +255712345678.",
    phoneInvalid: "Weka namba sahihi ya simu ya Tanzania, mfano 0712 345 678.",
    differentPhone: "Biashara yangu inatumia namba nyingine ya simu",
    businessPhoneLabel: "Namba ya simu ya biashara",
    businessPhonePlaceholder: "0712 345 678",
    passwordLabel: "Unda neno la siri",
    passwordPlaceholder: "Angalau herufi 6",
    submit: "Unda akaunti ya biashara",
    pending: "Tunaunda akaunti yako...",
    haveAccount: "Tayari una akaunti?",
    signIn: "Ingia",
    benefitsTitle: "Mpango wako wa kuanzia: Free",
    benefitCustomers: (limit) => `Wateja hadi ${limit}`,
    benefitUsers: (limit) => `Watumiaji hadi ${limit}`,
    benefitTrialSms: (count) => `SMS ${count} za majaribio`,
    planChosen: (name) => `Umechagua mpango wa ${name}`,
    planNextStep: (name) =>
      `Akaunti yako itaanza kwenye mpango wa Free. Baada ya kujisajili, utaweza kuchagua ${name} kwenye ukurasa wa Billing na kulipia hapo. Hakuna malipo yanayotozwa kwenye ukurasa huu.`,
    planFreeChosen: "Umechagua mpango wa Free",
    planFreeNext: "Hakuna malipo kwenye hatua hii. Akaunti yako itaanza kwenye mpango wa Free.",
  },
  forgot: {
    title: "Umesahau neno la siri",
    heading: "Badilisha neno la siri",
    subtitle:
      "Weka namba ya simu iliyo kwenye akaunti yako na tutakutumia msimbo wa tarakimu sita kwa SMS.",
    identifierLabel: "Namba ya simu au barua pepe",
    identifierPlaceholder: "0712 345 678 au wewe@mfano.com",
    submit: "Tuma msimbo",
    pending: "Inatuma...",
    gotCode: "Umepata msimbo?",
    enterCode: "Weka hapa",
    remembered: "Umeukumbuka?",
    signIn: "Ingia",
  },
  reset: {
    title: "Weka msimbo",
    heading: "Weka msimbo wako",
    subtitle: "Andika msimbo wa tarakimu sita kutoka kwenye SMS, kisha uchague neno jipya la siri.",
    identifierLabel: "Namba ya simu au barua pepe",
    identifierPlaceholder: "0712 345 678 au wewe@mfano.com",
    codeLabel: "Msimbo wa tarakimu sita",
    codePlaceholder: "123456",
    passwordLabel: "Neno jipya la siri",
    passwordPlaceholder: "Angalau herufi 6",
    submit: "Weka neno jipya la siri",
    pending: "Inahifadhi...",
    expired: "Msimbo umeisha muda?",
    resend: "Tuma mpya",
  },
  accessDenied: {
    heading: "Ufikiaji umezuiliwa",
    body: "Akaunti yako haina ruhusa ya kufungua ukurasa huu. Wasiliana na mmiliki wa biashara ikiwa unahitaji ufikiaji.",
    back: "Rudi kwenye dashibodi",
    signOut: "Toka",
  },
  messages: {
    genericError: "Tafadhali rekebisha sehemu zilizowekwa alama.",
    tooManyAttempts: (seconds) => `Majaribio mengi mno. Jaribu tena baada ya sekunde ${seconds}.`,
    tooManyPleaseWait: (seconds) => `Majaribio mengi mno. Tafadhali subiri sekunde ${seconds}.`,
    incorrectCredentials: "Namba ya simu/barua pepe au neno la siri si sahihi.",
    registerDuplicate:
      "Imeshindikana kujisajili na taarifa hizi. Jaribu kuingia au tumia namba nyingine au barua pepe nyingine.",
    registerFailed:
      "Imeshindikana kuunda akaunti yako. Onyesha upya ukurasa na ujaribu tena. Kama tayari umejisajili, ingia.",
    signInUnavailable: "Kuingia hakupatikani kwa sasa. Onyesha upya ukurasa na ujaribu tena.",
    formBlocked: "Fomu imezuiwa kwa usalama wako. Onyesha upya ukurasa na ujaribu tena.",
    resetNoPhone:
      "Akaunti hii haina namba ya simu, hivyo hatuwezi kutuma msimbo. Mwombe msimamizi akuwekee neno jipya la siri.",
    resetCodeSent:
      "Kama akaunti ipo, msimbo wa tarakimu sita unakuja kwa SMS. Unamalizika baada ya dakika 10.",
    resetCouldNotSend: "Imeshindikana kutuma msimbo. Jaribu tena baada ya muda mfupi.",
    resetCodeLocked: "Msimbo umekosewa mara nyingi. Omba msimbo mpya.",
    resetCodeExpired: "Msimbo huo umemalizika. Omba msimbo mpya.",
    resetCodeIncorrect: "Msimbo huo si sahihi.",
    resetFailed: "Imeshindikana kubadilisha neno la siri. Jaribu tena baada ya muda mfupi.",
  },
};

const EN: AuthCopy = {
  switchLabel: "Kiswahili",
  switchAria: "Switch language to Kiswahili",
  passwordShow: "Show password",
  passwordHide: "Hide password",
  login: {
    title: "Sign in",
    heading: "Welcome back",
    subtitle: "Sign in to your KREDOO credit notebook.",
    identifierLabel: "Phone or email",
    identifierPlaceholder: "0712 345 678 or you@example.com",
    passwordLabel: "Password",
    passwordPlaceholder: "Your password",
    submit: "Sign in",
    pending: "Signing in...",
    newHere: "New to KREDOO?",
    createAccount: "Create your account",
    forgot: "Forgot your password?",
    resetSuccess: "Password updated. Sign in with your new password.",
  },
  signIn: {
    title: "Sign in",
    heading: "Welcome back",
    subtitle: "Sign in to see who owes you and what they owe.",
  },
  register: {
    title: "Create your account",
    heading: "Start your credit notebook",
    subtitle: "Set up your business in a minute. No accounting experience needed.",
    nameLabel: "Full name",
    namePlaceholder: "e.g. Asha Mussa",
    businessLabel: "Business name",
    businessPlaceholder: "e.g. Asha General Store",
    phoneLabel: "Phone number",
    phonePlaceholder: "0712 345 678",
    phoneHint: "Use 0712 345 678, 255712345678 or +255712345678.",
    phoneInvalid: "Enter a valid Tanzanian mobile number, e.g. 0712 345 678.",
    differentPhone: "My business uses a different phone number",
    businessPhoneLabel: "Business phone number",
    businessPhonePlaceholder: "0712 345 678",
    passwordLabel: "Create a password",
    passwordPlaceholder: "At least 6 characters",
    submit: "Create business account",
    pending: "Creating your account...",
    haveAccount: "Already have an account?",
    signIn: "Sign in",
    benefitsTitle: "Your starting plan: Free",
    benefitCustomers: (limit) => `Up to ${limit} customers`,
    benefitUsers: (limit) => `Up to ${limit} users`,
    benefitTrialSms: (count) => `${count} trial SMS`,
    planChosen: (name) => `You chose the ${name} plan`,
    planNextStep: (name) =>
      `Your account starts on the Free plan. After signing up you can choose ${name} on the Billing page and pay there. No payment is taken on this page.`,
    planFreeChosen: "You chose the Free plan",
    planFreeNext: "There is no payment at this step. Your account starts on the Free plan.",
  },
  forgot: {
    title: "Forgot password",
    heading: "Reset your password",
    subtitle: "Enter the phone number on your account and we will text you a six-digit code.",
    identifierLabel: "Phone or email",
    identifierPlaceholder: "0712 345 678 or you@example.com",
    submit: "Send code",
    pending: "Sending...",
    gotCode: "Got the code?",
    enterCode: "Enter it here",
    remembered: "Remembered it?",
    signIn: "Sign in",
  },
  reset: {
    title: "Enter reset code",
    heading: "Enter your code",
    subtitle: "Type the six-digit code from the SMS, then choose a new password.",
    identifierLabel: "Phone or email",
    identifierPlaceholder: "0712 345 678 or you@example.com",
    codeLabel: "Six-digit code",
    codePlaceholder: "123456",
    passwordLabel: "New password",
    passwordPlaceholder: "At least 6 characters",
    submit: "Set new password",
    pending: "Saving...",
    expired: "Code expired?",
    resend: "Send a new one",
  },
  accessDenied: {
    heading: "Access restricted",
    body: "Your account does not have permission to open this page. Contact your business owner if you need access.",
    back: "Back to dashboard",
    signOut: "Sign out",
  },
  messages: {
    genericError: "Please correct the highlighted fields.",
    tooManyAttempts: (seconds) => `Too many attempts. Try again in ${seconds} seconds.`,
    tooManyPleaseWait: (seconds) => `Too many attempts. Please wait ${seconds} seconds.`,
    incorrectCredentials: "Phone/email or password is incorrect.",
    registerDuplicate:
      "Unable to register with these details. Try signing in or use a different phone or email.",
    registerFailed:
      "We could not create your account. Refresh the page and try again. If you already registered, sign in.",
    signInUnavailable: "Sign-in is temporarily unavailable. Refresh the page and try again.",
    formBlocked: "The form was blocked for your security. Refresh the page and try again.",
    resetNoPhone:
      "That account has no phone number, so we cannot text a code. Ask an administrator to reset it for you.",
    resetCodeSent:
      "If an account matches, a six-digit code is on its way by SMS. It expires in 10 minutes.",
    resetCouldNotSend: "We could not send a code. Try again in a moment.",
    resetCodeLocked: "Too many wrong codes. Request a new one.",
    resetCodeExpired: "That code has expired. Request a new one.",
    resetCodeIncorrect: "That code is not correct.",
    resetFailed: "We could not reset the password. Try again in a moment.",
  },
};

export const AUTH_COPY: Record<PublicLocale, AuthCopy> = { sw: SW, en: EN };

/** English validation messages produced by the shared Zod schemas, translated. */
const SW_VALIDATION: Record<string, string> = {
  "Enter a valid Tanzanian mobile number, for example 0712 345 678.":
    "Weka namba sahihi ya simu ya Tanzania, mfano 0712 345 678.",
  "Enter your phone or email.": "Weka namba ya simu au barua pepe.",
  "Enter a valid email or Tanzanian mobile number.":
    "Weka barua pepe au namba ya simu ya Tanzania iliyo sahihi.",
  "Use at least 6 characters.": "Tumia angalau herufi 6.",
  "Use at most 72 bytes (fewer for emoji or accented characters).":
    "Tumia takriban herufi 72 kwa juu (chache zaidi kwa emoji au herufi zenye alama).",
  "Your full name is required.": "Jina lako kamili linahitajika.",
  "Business name is required.": "Jina la biashara linahitajika.",
  "Business location is required.": "Eneo la biashara linahitajika.",
  "Password is required.": "Neno la siri linahitajika.",
  "Password is too long.": "Neno la siri ni refu mno.",
  "Enter your phone number.": "Weka namba yako ya simu.",
  "Enter your phone number or email.": "Weka namba ya simu au barua pepe yako.",
  "Enter the six-digit code.": "Weka msimbo wa tarakimu sita.",
  "Please correct the highlighted fields.": "Tafadhali rekebisha sehemu zilizowekwa alama.",
};

export function translateValidationMessage(locale: PublicLocale, message: string) {
  if (locale === "en") return message;
  const mapped = SW_VALIDATION[message];
  if (mapped) return mapped;
  if (/^Invalid input/i.test(message)) return "Thamani iliyoingizwa si sahihi.";
  if (/too small/i.test(message)) return "Thamani ni ndogo mno.";
  if (/too big/i.test(message)) return "Thamani ni kubwa mno.";
  return message;
}

export function localizeFieldErrors(
  locale: PublicLocale,
  errors: Record<string, string[] | undefined>,
): Record<string, string[] | undefined> {
  if (locale === "en") return errors;
  return Object.fromEntries(
    Object.entries(errors).map(([field, messages]) => [
      field,
      messages?.map((message) => translateValidationMessage(locale, message)),
    ]),
  );
}

export type OnboardingCopy = {
  stepOf: (step: number) => string;
  progressAria: string;
  savedNote: string;
  titles: { name: string; phone: string; address: string; language: string; reminders: string };
  labels: { name: string; phone: string; address: string; language: string; reminders: string };
  addressPlaceholder: string;
  reminderOff: string;
  reminderOn: string;
  reminderHint: string;
  save: string;
  finish: string;
  pending: string;
  staffHeading: string;
  staffBody: string;
  signOut: string;
  back: string;
  messages: { ownerOnly: string; earlierSteps: string; couldNotSave: string };
};

export const ONBOARDING_COPY: Record<PublicLocale, OnboardingCopy> = {
  sw: {
    stepOf: (step) => `Hatua ${step} kati ya 5`,
    progressAria: "Maendeleo ya kuanzisha biashara",
    savedNote: "Maendeleo yako yanahifadhiwa kila unapoendelea.",
    titles: {
      name: "Biashara yako inaitwaje?",
      phone: "Namba ya simu ya biashara",
      address: "Biashara yako iko wapi?",
      language: "Lugha unayopendelea",
      reminders: "Vikumbusho vya malipo",
    },
    labels: {
      name: "Jina la biashara",
      phone: "Namba ya simu ya biashara",
      address: "Eneo la biashara",
      language: "Lugha unayopendelea kwa ujumbe wa wateja",
      reminders: "Chaguo la kawaida la vikumbusho",
    },
    addressPlaceholder: "mf. Kariakoo, Dar es Salaam",
    reminderOff: "Zimezimwa — nitawakumbusha wateja mwenyewe",
    reminderOn: "Zimewashwa — panga vikumbusho vya malipo",
    reminderHint:
      "Unaweza kubadilisha hii kwenye Mipangilio. Kutuma SMS kunahitaji mtoa huduma aliyewekwa.",
    save: "Hifadhi na uendelee",
    finish: "Kamilisha usanidi",
    pending: "Inahifadhi...",
    staffHeading: "Biashara yako inaandaliwa",
    staffBody: "Mwombe mmiliki kamilishe usanidi wa biashara kabla ya kuanza.",
    signOut: "Toka",
    back: "Rudi",
    messages: {
      ownerOnly: "Mmiliki tu anaweza kukamilisha usanidi.",
      earlierSteps: "Tafadhali kamilisha hatua za awali kwanza.",
      couldNotSave: "Imeshindikana kuhifadhi hatua hii. Onyesha upya ukurasa na ujaribu tena.",
    },
  },
  en: {
    stepOf: (step) => `Step ${step} of 5`,
    progressAria: "Business setup progress",
    savedNote: "Your progress is saved each time you continue.",
    titles: {
      name: "What is your business called?",
      phone: "Your business phone",
      address: "Where is your business?",
      language: "Your preferred language",
      reminders: "Payment reminders",
    },
    labels: {
      name: "Business name",
      phone: "Business phone",
      address: "Business location",
      language: "Preferred language for customer messages",
      reminders: "Default reminder preference",
    },
    addressPlaceholder: "e.g. Kariakoo, Dar es Salaam",
    reminderOff: "Off — I will remind customers myself",
    reminderOn: "On — schedule payment reminders",
    reminderHint: "You can change this in Settings. SMS delivery needs a configured provider.",
    save: "Save and continue",
    finish: "Finish setup",
    pending: "Saving...",
    staffHeading: "Your business is being set up",
    staffBody: "Ask the owner to finish business setup before you start.",
    signOut: "Sign out",
    back: "Back",
    messages: {
      ownerOnly: "Only the business owner can complete setup.",
      earlierSteps: "Please complete the earlier steps first.",
      couldNotSave: "We could not save this step. Refresh the page and try again.",
    },
  },
};
