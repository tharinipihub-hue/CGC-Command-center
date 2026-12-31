import { env } from '../config/env';

export interface WorkbenchGenerateRequest {
  campaign_type: 'newsletter' | 'occasion';
  brief: string;
  occasion_name?: string;
  recipient_name?: string;
  recipient_email?: string;
  company?: string;
  sector?: string;
  designation?: string;
  location?: string;
}

export interface GeneratedCampaignCopy {
  header_title: string;
  header_subtitle: string;
  subject: string;
  headline: string;
  hero_body_1: string;
  hero_body_2: string;
  hero_body_3?: string;
  section2_intro?: string;
  cta_heading?: string;
  cta_body?: string;
  cta_button_text?: string;
  closing_body?: string;
  closing_tagline?: string;
  pillars: string[];
  html_email?: string;
  whatsapp_message?: string;
  content_source: string;
}

/**
 * Synthesizes the fourth newsletter closing section strictly from the whitepaper/brief
 * when the external SNS Workbench workflow omits closing_body.
 */
async function generateFourthSectionFromWhitepaper(params: {
  brief: string;
  headline: string;
  heroBody1: string;
  existingTagline: string;
}): Promise<{ closing_body: string; closing_tagline: string }> {
  if (!env.groqApiKey) {
    return { closing_body: '', closing_tagline: params.existingTagline };
  }

  try {
    const briefExcerpt = params.brief.slice(0, 12000);
    const model = /^gpt-oss-/i.test(env.groqModel)
      ? `openai/${env.groqModel}`
      : env.groqModel || 'openai/gpt-oss-120b';
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.groqApiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_completion_tokens: 800,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You write the fourth (closing perspective) section of an executive B2B newsletter strictly grounded in the provided whitepaper/brief. Return valid JSON with keys "closing_body" and "closing_tagline". "closing_body" must be 2 concise, authoritative sentences (25-45 words total) capturing the core strategic takeaway of the whitepaper—do NOT start with "In conclusion" or "To summarize", do NOT invent unstated metrics or facts, and never use awkward portmanteau acronyms like "GCCaaS" (write "GCC-as-a-Service" or "GCC" instead). Example tone: "Cybersecurity is no longer just about controlling access. It\'s about governing intelligent actions, protecting sensitive data, and building confidence in an AI-driven enterprise." "closing_tagline" must be a punchy 3-part closing statement in 7-11 words (e.g. "Secure the data. Control the agent. Preserve enterprise trust.").',
          },
          {
            role: 'user',
            content: JSON.stringify({
              whitepaper_brief: briefExcerpt,
              newsletter_headline: params.headline,
              opening_summary: params.heroBody1,
              existing_tagline: params.existingTagline || undefined,
            }),
          },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      console.warn('[Nurturing Workbench] Fourth section Groq error:', response.status, errText.slice(0, 300));
      return { closing_body: '', closing_tagline: params.existingTagline };
    }

    const result = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = result.choices?.[0]?.message?.content;
    if (!rawContent) {
      return { closing_body: '', closing_tagline: params.existingTagline };
    }

    const parsed = JSON.parse(rawContent) as Record<string, unknown>;
    return {
      closing_body: typeof parsed.closing_body === 'string' ? parsed.closing_body.trim() : '',
      closing_tagline:
        params.existingTagline ||
        (typeof parsed.closing_tagline === 'string' ? parsed.closing_tagline.trim() : ''),
    };
  } catch (err) {
    console.warn('[Nurturing Workbench] Fourth section synthesis skipped:', (err as Error).message);
    return { closing_body: '', closing_tagline: params.existingTagline };
  }
}

async function enrichFestivalSections(params: {
  occasion: string;
  recipientName: string;
  company: string;
  location: string;
  heroBody1: string;
  heroBody2: string;
  existingHeroBody3: string;
  existingSection2Intro: string;
  existingClosingBody: string;
  existingClosingTagline: string;
}): Promise<{
  hero_body_3: string;
  section2_intro: string;
  closing_body: string;
  closing_tagline: string;
}> {
  if (!env.groqApiKey) {
    return {
      hero_body_3: params.existingHeroBody3,
      section2_intro: params.existingSection2Intro,
      closing_body: params.existingClosingBody,
      closing_tagline: params.existingClosingTagline,
    };
  }

  try {
    const model = /^gpt-oss-/i.test(env.groqModel)
      ? `openai/${env.groqModel}`
      : env.groqModel || 'openai/gpt-oss-120b';
    const isEvent = /\b(event|webinar|summit|workshop|conference|meetup|roundtable|hackathon|launch|seminar|session|hosted|hosting|conducting)\b/i.test(
      params.occasion
    );
    const systemPrompt = isEvent
      ? 'You write executive event communications for events conducted by SNS Square. Match the tense of the brief: if past ("had / hosted"), thank attendees and share highlights; if ongoing ("having / hosting"), share live excitement; if upcoming ("going to have / upcoming"), warmly invite the client. Return valid JSON with keys "hero_body_3", "section2_intro", "closing_body", "closing_tagline". "hero_body_3": 2 sentences on what makes this SNS Square event valuable for the client. "section2_intro": 1-2 sentences introducing the event highlights/agenda below. "closing_body": 2 warm sentences expressing how much we value their participation/presence. "closing_tagline": a 3-part closing phrase (6-10 words).'
      : 'You write warm, heartfelt, strictly non-commercial festival wishes directly from SNS Square ("we wish you...", "wishing you..."). Never include sales pitches, demos, or product CTAs. Return valid JSON with keys "hero_body_3", "section2_intro", "closing_body", "closing_tagline". "hero_body_3": 2 warm sentences in "we wish you" voice honoring the cultural spirit of the occasion for the client and their team. "section2_intro": 1-2 short sentences introducing our festive wishes below. "closing_body": 2 warm sentences wishing peace, joy, health, and togetherness in the season ahead. "closing_tagline": a warm 3-part festive sign-off phrase (6-10 words, e.g., "Warmth in every home. Peace in every heart. Joy in every step.").';

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.groqApiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.45,
        max_completion_tokens: 900,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: systemPrompt,
          },
          {
            role: 'user',
            content: JSON.stringify({
              occasion: params.occasion,
              recipient_name: params.recipientName,
              company: params.company,
              location: params.location,
              opening_body_1: params.heroBody1,
              opening_body_2: params.heroBody2,
            }),
          },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      return {
        hero_body_3: params.existingHeroBody3,
        section2_intro: params.existingSection2Intro,
        closing_body: params.existingClosingBody,
        closing_tagline: params.existingClosingTagline,
      };
    }

    const result = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = result.choices?.[0]?.message?.content;
    if (!rawContent) {
      return {
        hero_body_3: params.existingHeroBody3,
        section2_intro: params.existingSection2Intro,
        closing_body: params.existingClosingBody,
        closing_tagline: params.existingClosingTagline,
      };
    }

    const parsed = JSON.parse(rawContent) as Record<string, unknown>;
    return {
      hero_body_3:
        params.existingHeroBody3 ||
        (typeof parsed.hero_body_3 === 'string' ? parsed.hero_body_3.trim() : ''),
      section2_intro:
        params.existingSection2Intro ||
        (typeof parsed.section2_intro === 'string' ? parsed.section2_intro.trim() : ''),
      closing_body:
        params.existingClosingBody ||
        (typeof parsed.closing_body === 'string' ? parsed.closing_body.trim() : ''),
      closing_tagline:
        params.existingClosingTagline ||
        (typeof parsed.closing_tagline === 'string' ? parsed.closing_tagline.trim() : ''),
    };
  } catch (err) {
    console.warn('[Nurturing Workbench] Festival enrichment skipped:', (err as Error).message);
    return {
      hero_body_3: params.existingHeroBody3,
      section2_intro: params.existingSection2Intro,
      closing_body: params.existingClosingBody,
      closing_tagline: params.existingClosingTagline,
    };
  }
}

export async function generateViaWorkbench(
  input: WorkbenchGenerateRequest
): Promise<GeneratedCampaignCopy> {
  const isOccasion = input.campaign_type === 'occasion';
  const briefLines = input.brief
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
  const briefTopic = briefLines[0] || input.brief.trim();
  const briefKeyPoints = briefLines.length > 1 ? briefLines.slice(1) : [];

  const payload = {
    action: 'generate_preview',
    raw_action: 'generate_preview',
    campaign_type: input.campaign_type,
    brief: input.brief,
    // The deployed webhook interpolates campaign_brief as source text; an object
    // is coerced to "[object Object]" inside its prompt and produces generic copy.
    campaign_brief: input.brief,
    brief_topic: briefTopic,
    brief_key_points: briefKeyPoints,
    topic: input.brief,
    prompt: input.brief,
    instructions: input.brief,
    occasion_name: isOccasion ? input.occasion_name || input.brief : '',
    to_email: input.recipient_email || '',
    name: input.recipient_name || 'Executive Leader',
    recipient_name: input.recipient_name || 'Executive Leader',
    // Keep newsletter copy brief-driven rather than lecturing a specific company
    company: isOccasion ? input.company || 'Your Organization' : 'enterprise organizations',
    sector: input.sector || 'Technology',
    designation: input.designation || 'Executive',
    location: input.location || 'Global',
    client_info: {
      name: input.recipient_name || 'Executive Leader',
      company: isOccasion ? input.company || 'Your Organization' : 'enterprise organizations',
      sector: input.sector || 'Technology',
      role: input.designation || 'Executive',
      location: input.location || 'Global',
      email: input.recipient_email || '',
      opt_in: true,
      suppressed: false,
    },
  };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (env.workbenchWebhookToken) {
    headers['X-SNS-Webhook-Token'] = env.workbenchWebhookToken;
  }

  const response = await fetch(env.workbenchWebhookUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45000),
  });

  if (!response.ok) {
    throw new Error(`SNS Workbench returned HTTP ${response.status}`);
  }

  const raw = (await response.json()) as Record<string, any>;
  const itemJson = Array.isArray(raw?.items) && raw.items[0]?.json ? raw.items[0].json : null;
  const data = (
    itemJson?._responseData && typeof itemJson._responseData === 'object'
      ? itemJson._responseData
      : itemJson && typeof itemJson === 'object'
        ? itemJson
        : raw?.result?.body && typeof raw.result.body === 'object'
          ? raw.result.body
          : raw?.result && typeof raw.result === 'object'
            ? raw.result
            : raw
  ) as Record<string, any>;

  const subject = String(data.subject || data.subject_line || '').trim();
  const headline = String(data.headline || data.preview_text || briefTopic).trim();
  const heroBody1 = String(
    data.hero_body_1 || data.executive_summary || data.preview_text || ''
  ).trim();
  if (
    !subject ||
    !headline ||
    heroBody1.toLowerCase().includes('uniquely positioned to operationalize')
  ) {
    console.error(
      '[Nurturing Workbench] Incomplete response:',
      JSON.stringify({
        responseKeys: Object.keys(data),
        hasSubject: Boolean(subject),
        hasHeadline: Boolean(headline),
        hasPreviewText: Boolean(data.preview_text),
      })
    );
    throw new Error(
      'The workflow returned generic newsletter copy instead of using the brief. Add the source text or key points to the brief, then retry.'
    );
  }

  let parsedChoiceJson: Record<string, any> | null = null;
  const choiceContent = raw?.result?.body?.choices?.[0]?.message?.content;
  if (typeof choiceContent === 'string' && choiceContent.trim().startsWith('{')) {
    try {
      parsedChoiceJson = JSON.parse(choiceContent) as Record<string, any>;
    } catch {
      parsedChoiceJson = null;
    }
  }

  const existingHeroBody3 = String(data.hero_body_3 || parsedChoiceJson?.hero_body_3 || '').trim();
  const existingSection2Intro = String(
    data.section2_intro || parsedChoiceJson?.section2_intro || ''
  ).trim();
  const existingClosingBody = String(
    data.closing_body ||
      data.section4_body ||
      data.closing_paragraph ||
      data.closing_message ||
      parsedChoiceJson?.closing_body ||
      parsedChoiceJson?.section4_body ||
      parsedChoiceJson?.closing_paragraph ||
      parsedChoiceJson?.closing_message ||
      ''
  ).trim();
  const existingClosingTagline = String(
    data.closing_tagline || parsedChoiceJson?.closing_tagline || ''
  ).trim();

  const festivalEnriched =
    isOccasion &&
    (!existingHeroBody3 || !existingSection2Intro || !existingClosingBody || !existingClosingTagline)
      ? await enrichFestivalSections({
          occasion: input.occasion_name || input.brief,
          recipientName: input.recipient_name || 'Executive Leader',
          company: input.company || 'Your Organization',
          location: input.location || 'Global',
          heroBody1,
          heroBody2: String(data.hero_body_2 || ''),
          existingHeroBody3,
          existingSection2Intro,
          existingClosingBody,
          existingClosingTagline,
        })
      : {
          hero_body_3: existingHeroBody3,
          section2_intro: existingSection2Intro,
          closing_body: existingClosingBody,
          closing_tagline: existingClosingTagline,
        };

  const fourthSection =
    !isOccasion && !existingClosingBody
      ? await generateFourthSectionFromWhitepaper({
          brief: input.brief,
          headline: String(data.headline || ''),
          heroBody1,
          existingTagline: existingClosingTagline,
        })
      : {
          closing_body: isOccasion ? festivalEnriched.closing_body : existingClosingBody,
          closing_tagline: isOccasion ? festivalEnriched.closing_tagline : existingClosingTagline,
        };

  return {
    header_title: String(data.header_title || (isOccasion ? 'Festive Greetings' : 'Executive Briefing')),
    header_subtitle: String(
      data.header_subtitle || (isOccasion ? 'Celebrating Shared Milestones' : 'Executive Briefing')
    ),
    subject: subject.length > 90 ? `${subject.slice(0, 87).trim()}...` : subject,
    headline,
    hero_body_1: heroBody1,
    hero_body_2: String(data.hero_body_2 || ''),
    hero_body_3: isOccasion ? festivalEnriched.hero_body_3 : existingHeroBody3,
    section2_intro: isOccasion ? festivalEnriched.section2_intro : existingSection2Intro,
    cta_heading: String(data.cta_heading || ''),
    cta_body: String(data.cta_body || ''),
    cta_button_text: String(data.cta_button_text || ''),
    closing_body: fourthSection.closing_body,
    closing_tagline: fourthSection.closing_tagline || existingClosingTagline,
    pillars: Array.isArray(data.pillars) ? data.pillars.map(String) : [],
    html_email: typeof data.html_email === 'string' ? data.html_email : undefined,
    whatsapp_message: typeof data.whatsapp_message === 'string' ? data.whatsapp_message : undefined,
    content_source: String(data.content_source || 'sns_workbench'),
  };
}
