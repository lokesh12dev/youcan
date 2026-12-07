export interface LearnArticleSeedItem {
  title: string;
  category: string;
  readMinutes: number;
  summary: string;
  body: string;
}

type TopicSpec = {
  title: string;
  category: string;
  readMinutes: number;
  summary: string;
  overview: string;
  protocol: string[];
  mistakes: string;
  takeaway: string;
};

export function renderEditorialArticle(spec: TopicSpec): LearnArticleSeedItem {
  const protocolLines = spec.protocol.map((step, i) => `${i + 1}. ${step}`).join('\n');
  return {
    title: spec.title,
    category: spec.category,
    readMinutes: spec.readMinutes,
    summary: spec.summary,
    body: [
      `## Overview`,
      spec.overview,
      ``,
      `## Practical Protocol & Technique`,
      protocolLines,
      ``,
      `## Common Mistakes`,
      spec.mistakes,
      ``,
      `## Key Takeaways`,
      spec.takeaway,
    ].join('\n'),
  };
}
