const INSTRUCTION_LABEL_REGEX =
  /^(?:<strong>|<b>)?\s*(?:Bold\s+Subheading|Bold\s+[^:<]*?Title\s*\d*|Main\s+Heading|Introduction|Body\s+Content|Closing\s+Message|Email\s+Section|Content\s+Block|CTA|Call\s+to\s+Action|Subject\s+Line)\s*:?\s*(?:<\/strong>|<\/b>)?\s*/gi;

export function sanitizeEmailText(input?: string): string {
  if (!input || typeof input !== 'string') return '';
  let text = input.trim();

  // Strip leaked AI instruction labels at start of string or after line breaks/tags
  text = text.replace(INSTRUCTION_LABEL_REGEX, '');
  text = text.replace(
    /(\n|<br\s*\/?>|<p>)\s*(?:<strong>|<b>)?\s*(?:Bold\s+Subheading|Bold\s+[^:<]*?Title\s*\d*|Main\s+Heading|Introduction|Body\s+Content|Closing\s+Message|Email\s+Section|Content\s+Block|CTA|Call\s+to\s+Action|Subject\s+Line)\s*:?\s*(?:<\/strong>|<\/b>)?\s*/gi,
    '$1'
  );

  // Convert exposed Markdown bold **text** to <strong>text</strong>
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Replace awkward/mispronounced acronym "GCCaaS" with clear phrasing
  text = text.replace(/GCC-as-a-Service\s*\(\s*GCCaaS\s*\)/gi, 'GCC-as-a-Service');
  text = text.replace(/\bGCCaaS\b/gi, 'GCC-as-a-Service');

  return text.trim();
}

export function sanitizeGeneratedCopy<T extends Record<string, any>>(generated: T): T {
  if (!generated || typeof generated !== 'object') return generated;
  return {
    ...generated,
    header_title: sanitizeEmailText(generated.header_title),
    header_subtitle: sanitizeEmailText(generated.header_subtitle),
    subject: sanitizeEmailText(generated.subject),
    headline: sanitizeEmailText(generated.headline),
    hero_body_1: sanitizeEmailText(generated.hero_body_1),
    hero_body_2: sanitizeEmailText(generated.hero_body_2),
    hero_body_3: sanitizeEmailText(generated.hero_body_3),
    section2_intro: sanitizeEmailText(generated.section2_intro),
    cta_heading: sanitizeEmailText(generated.cta_heading),
    cta_body: sanitizeEmailText(generated.cta_body),
    cta_button_text: sanitizeEmailText(generated.cta_button_text),
    closing_body: sanitizeEmailText(generated.closing_body),
    closing_tagline: sanitizeEmailText(generated.closing_tagline),
    whatsapp_message: generated.whatsapp_message
      ? sanitizeEmailText(generated.whatsapp_message)
      : generated.whatsapp_message,
    pillars: Array.isArray(generated.pillars)
      ? generated.pillars.map((p: string) => sanitizeEmailText(p)).filter(Boolean)
      : generated.pillars,
  };
}
