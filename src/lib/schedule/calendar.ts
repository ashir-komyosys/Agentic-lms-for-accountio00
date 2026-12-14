export function karachiDateKey(date: Date | string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(date));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "00";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function shiftKarachiDateKey(key: string, days: number) {
  const date = new Date(`${key}T12:00:00+05:00`);
  date.setUTCDate(date.getUTCDate() + days);
  return karachiDateKey(date);
}

export function shiftCalendarMonth(key: string, amount: number) {
  const [year, month, day] = key.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + amount, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const value = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(day, lastDay)));
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}-${String(value.getUTCDate()).padStart(2, "0")}`;
}

export function calendarDateKeys(selectedDate: string, view: "WEEK" | "MONTH") {
  if (view === "WEEK") {
    const weekday = new Date(`${selectedDate}T12:00:00+05:00`).getUTCDay();
    const monday = shiftKarachiDateKey(selectedDate, -((weekday + 6) % 7));
    return Array.from({ length: 7 }, (_, index) => shiftKarachiDateKey(monday, index));
  }

  const monthStart = `${selectedDate.slice(0, 7)}-01`;
  const weekday = new Date(`${monthStart}T12:00:00+05:00`).getUTCDay();
  const firstOffset = (weekday + 6) % 7;
  const lastDay = new Date(Date.UTC(Number(selectedDate.slice(0, 4)), Number(selectedDate.slice(5, 7)), 0)).getUTCDate();
  const cellCount = Math.ceil((firstOffset + lastDay) / 7) * 7;
  const gridStart = shiftKarachiDateKey(monthStart, -firstOffset);
  return Array.from({ length: cellCount }, (_, index) => shiftKarachiDateKey(gridStart, index));
}
