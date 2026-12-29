/**
 * The winter holidays: from December 20 to January 6, UTC. The village is
 * snowed in and the houses wear lights. Pure.
 */
export function isHolidays(now: number): boolean {
  const d = new Date(now)
  const month = d.getUTCMonth()
  const day = d.getUTCDate()
  return (month === 11 && day >= 20) || (month === 0 && day <= 6)
}
