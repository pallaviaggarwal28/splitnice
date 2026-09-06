export const formatDateToLocal = (
  dateStr: string,
  locale: string = 'sv-SE',
) => {
  const date = new Date(dateStr);
  const options: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  };
  const formatter = new Intl.DateTimeFormat(locale, options);
  return formatter.format(date);
};

const validEmailRegex = RegExp(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)

export const isValidEmail = (email: string) => validEmailRegex.test(email);
