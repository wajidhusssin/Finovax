import { splitHighlightSegments } from '../utils/search';

interface SearchHighlightTextProps {
  text: string;
  query: string;
}

export function SearchHighlightText({ text, query }: SearchHighlightTextProps) {
  const segments = splitHighlightSegments(text, query);

  return (
    <>
      {segments.map((segment, index) =>
        segment.highlight ? (
          <mark
            key={index}
            className="search-highlight bg-[#10B981]/20 text-[#10B981] font-semibold rounded px-0.5"
          >
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        )
      )}
    </>
  );
}
