import type { Plan, TripDocument, Vote } from "../types.js";

export function tripView(trip: TripDocument, email: string) {
  const plans = [...(trip.plans ?? [])].sort((a, b) => a.time.localeCompare(b.time));
  const votes = trip.votes ?? [];
  const options = trip.voteOptions ?? ["Gion", "Kawaramachi", "Kyoto Station"];
  const ownVote = votes.find((vote: Vote) => vote.email === email);
  const totals = votes.reduce<Record<string, number>>((result, vote) => {
    result[vote.choice] = (result[vote.choice] ?? 0) + 1;
    return result;
  }, {});
  const winningChoice = Object.entries(totals).sort((a, b) => b[1] - a[1])[0]?.[0] ?? options[0];

  return {
    slug: trip.slug,
    name: trip.name,
    dates: trip.dates,
    destinations: trip.destinations,
    travelers: trip.travelers,
    budget: trip.budget,
    plans,
    vote: {
      question: trip.voteQuestion ?? "Where should we stay in Kyoto?",
      options,
      descriptions: trip.voteDescriptions ?? [
        "Historic streets and quiet mornings",
        "Central, lively, and easy to walk",
        "Best transport connections",
      ],
      count: votes.length,
      totalTravelers: Array.isArray(trip.travelers) ? trip.travelers.length : 5,
      hasVoted: Boolean(ownVote),
      selectedChoice: ownVote?.choice ?? winningChoice,
      winningChoice,
    },
  };
}

export function planView(plan: Plan) {
  return { plan };
}
