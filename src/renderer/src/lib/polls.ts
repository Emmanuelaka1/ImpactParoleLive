/** Dépouillement d'un sondage : calcule les pourcentages, le total et l'option en tête. */
export interface PollOptionTally {
  label: string
  votes: number
  pct: number // 0–100, arrondi
}
export interface PollTally {
  options: PollOptionTally[]
  total: number
  leaderIndex: number // -1 si aucun vote
}

export function tallyPoll(options: { label: string; votes: number }[]): PollTally {
  const total = options.reduce((s, o) => s + Math.max(0, o.votes), 0)
  let leaderIndex = -1
  let best = 0
  const tallied = options.map((o, i) => {
    const v = Math.max(0, o.votes)
    if (total > 0 && v > best) { best = v; leaderIndex = i }
    return { label: o.label, votes: v, pct: total > 0 ? Math.round((v / total) * 100) : 0 }
  })
  return { options: tallied, total, leaderIndex }
}
