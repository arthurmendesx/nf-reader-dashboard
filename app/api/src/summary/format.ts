export const truncate = (text: string, max = 34) =>
  text.length > max ? `${text.slice(0, max)}...` : text;

export const average = (values: number[]) =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : 0;
