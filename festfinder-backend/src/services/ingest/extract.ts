import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { plainText } from '../../lib/places.ts';
import { cleanText } from './normalize.ts';
import { onlyWhen } from './when.ts';

/*
 * What an Instagram caption says about a night: its name, who plays, where, and a short description
 * in both languages. Claude reads it when ANTHROPIC_API_KEY is set; every name it gives must be in
 * the caption, word for word (accents and case aside), or it is dropped. Without Claude, or when
 * its answer does not hold, the rules below read the name from the caption's first line. The date
 * is never Claude's: when.ts reads it.
 */

export interface CaptionRead {
  /** False for a menu, a recap or a hiring post; null when the rules cannot tell. */
  isEvent: boolean | null;
  title: string | null;
  lineup: string[];
  venue: string | null;
  description: { en: string; vi: string } | null;
}

export interface CaptionReader { read(caption: string): Promise<CaptionRead> }

/** The caption's first line without the parts that only say when: "ROADTRIP TO CINÉ #20 - BASSJACKERS - FRIDAY 18.09" → "ROADTRIP TO CINÉ #20 - BASSJACKERS". */
export function readByRules(caption: string): CaptionRead {
  const first = caption.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  const parts = first.split(/\s+[-|–—•·]\s+/).filter((p) => !onlyWhen(p));
  return { isEvent: null, title: cleanText(parts.join(' - ').replace(/[\s|:–—-]+$/, ''), 160), lineup: [], venue: null, description: null };
}

/** Claude's names, kept only where the caption says them. */
export function keepQuoted(read: CaptionRead, caption: string): CaptionRead {
  const said = plainText(caption);
  const inCaption = (s: string | null) => (s && plainText(s) && said.includes(plainText(s)) ? s : null);
  return { ...read, title: inCaption(read.title), venue: inCaption(read.venue), lineup: read.lineup.filter((a) => inCaption(a)) };
}

const Answer = z.object({
  isEvent: z.boolean(),
  title: z.string().max(160).nullable(),
  lineup: z.array(z.string().max(100)).max(40),
  venue: z.string().max(160).nullable(),
  descriptionEn: z.string().max(1200).nullable(),
  descriptionVi: z.string().max(1200).nullable(),
});

const TOOL = {
  name: 'listing',
  description: 'The night this Instagram post announces, for an event listing.',
  input_schema: {
    type: 'object' as const,
    properties: {
      isEvent: { type: 'boolean', description: 'True only if the post announces a party, club night, rave or festival on a coming date. False for menus, recaps, hiring, merch, giveaways.' },
      title: { type: ['string', 'null'], description: "The night's name exactly as written in the caption, without the date, weekday or time." },
      lineup: { type: 'array', items: { type: 'string' }, description: 'DJs and artists exactly as written in the caption. Empty if none.' },
      venue: { type: ['string', 'null'], description: 'The venue exactly as written, if the caption names one.' },
      descriptionEn: { type: ['string', 'null'], description: 'Two or three sentences in English about the night, only from the caption.' },
      descriptionVi: { type: ['string', 'null'], description: 'The same in Vietnamese.' },
    },
    required: ['isEvent', 'title', 'lineup', 'venue', 'descriptionEn', 'descriptionVi'],
  },
};

const SYSTEM = 'You read Instagram posts of nightclubs and promoters in Asia for FeestFinder, an EDM event listing. Copy names exactly as written; never invent a name, a date, a price or a fact. Leave out calls to action (inbox, DM, hotline, table booking, prices of tables or bottles), hashtags and emoji.';

export class ClaudeCaptions implements CaptionReader {
  private readonly client: Anthropic;
  private readonly model: string;
  constructor(model: string, client = new Anthropic()) { this.model = model; this.client = client; }

  async read(caption: string): Promise<CaptionRead> {
    const res = await this.client.messages.create({
      model: this.model, max_tokens: 1500, system: SYSTEM,
      tools: [TOOL], tool_choice: { type: 'tool', name: TOOL.name },
      messages: [{ role: 'user', content: caption.slice(0, 5000) }],
    });
    const use = res.content.find((c) => c.type === 'tool_use');
    const a = Answer.safeParse(use?.type === 'tool_use' ? use.input : null);
    if (!a.success) return readByRules(caption);
    const d = a.data;
    const read = keepQuoted({
      isEvent: d.isEvent, title: d.title, lineup: d.lineup, venue: d.venue,
      description: d.descriptionEn && d.descriptionVi ? { en: d.descriptionEn.trim(), vi: d.descriptionVi.trim() } : null,
    }, caption);
    return { ...read, title: read.title ?? readByRules(caption).title };
  }
}
