import type { CampusGraph, RouteMetric } from "../index";

export type NavigationIntent = {
  from: string;
  to: string;
  metric: RouteMetric;
};

type Mention = {
  buildingId: string;
  index: number;
  length: number;
};

export function parseNavigationIntent(text: string, campus: CampusGraph): NavigationIntent | undefined {
  const mentions = findBuildingMentions(text, campus);
  if (mentions.length < 2) {
    return undefined;
  }

  const [from, to] = mentions;
  return {
    from: from.buildingId,
    to: to.buildingId,
    metric: inferMetric(text)
  };
}

export async function parseNavigationIntentWithLlmFallback(
  text: string,
  campus: CampusGraph,
  llm?: (text: string, campus: CampusGraph) => Promise<NavigationIntent | undefined>
): Promise<NavigationIntent | undefined> {
  return parseNavigationIntent(text, campus) ?? (llm ? await llm(text, campus) : undefined);
}

function findBuildingMentions(text: string, campus: CampusGraph): Mention[] {
  const normalizedText = text.toLowerCase();
  const mentions: Mention[] = [];

  for (const building of campus.buildings) {
    const names = [building.name, building.id, ...(building.aliases ?? [])]
      .map((name) => name.trim())
      .filter(Boolean)
      .sort((left, right) => right.length - left.length);

    const match = names
      .map((name) => ({ name, index: normalizedText.indexOf(name.toLowerCase()) }))
      .filter((candidate) => candidate.index >= 0)
      .sort((left, right) => left.index - right.index || right.name.length - left.name.length)[0];

    if (match) {
      mentions.push({
        buildingId: building.id,
        index: match.index,
        length: match.name.length
      });
    }
  }

  return mentions.sort((left, right) => left.index - right.index || right.length - left.length);
}

function inferMetric(text: string): RouteMetric {
  return /最快|最省时|省时|时间最短|fast/i.test(text) ? "time" : "distance";
}
