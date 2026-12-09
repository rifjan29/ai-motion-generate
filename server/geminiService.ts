import { GoogleGenAI, Type } from '@google/genai';
import {
  CONTENT_CATEGORIES,
  MOTION_STYLES,
  type ContentCategory,
  type MotionStyle,
  type ScriptRecord,
  type StoryboardScene,
} from '../src/shared/types.js';
import { generateUniqueContentId, rebalanceSceneTimings } from '../src/shared/scriptLogic.js';

const MODEL_NAME = 'gemini-4-hydrogen';

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to generate scripts.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 700 * attempt));
      }
    }
  }
  throw lastErr;
}

const sceneSchema = {
  type: Type.OBJECT,
  properties: {
    scene_id: { type: Type.INTEGER },
    start_time: { type: Type.INTEGER },
    end_time: { type: Type.INTEGER },
    narration: { type: Type.STRING },
    main_text: { type: Type.STRING },
    supporting_text: { type: Type.STRING },
    visual_description: { type: Type.STRING },
    animation_style: { type: Type.STRING },
    transition: { type: Type.STRING },
    background: { type: Type.STRING },
    sound_effect: { type: Type.STRING },
  },
  required: [
    'scene_id',
    'start_time',
    'end_time',
    'narration',
    'main_text',
    'supporting_text',
    'visual_description',
    'animation_style',
    'transition',
    'background',
    'sound_effect',
  ],
};

const scriptResponseSchema = {
  type: Type.OBJECT,
  properties: {
    content_id: { type: Type.STRING },
    topic: { type: Type.STRING },
    category: {
      type: Type.STRING,
      enum: [...CONTENT_CATEGORIES],
    },
    motion_style: {
      type: Type.STRING,
      enum: [...MOTION_STYLES],
    },
    duration: { type: Type.INTEGER },
    language: { type: Type.STRING },
    target_audience: { type: Type.STRING },
    tone: { type: Type.STRING },
    hook: { type: Type.STRING },
    narration: { type: Type.STRING },
    scenes: {
      type: Type.ARRAY,
      items: sceneSchema,
    },
    youtube_title: { type: Type.STRING },
    youtube_description: { type: Type.STRING },
    youtube_tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    thumbnail_prompt: { type: Type.STRING },
  },
  required: [
    'content_id',
    'topic',
    'category',
    'motion_style',
    'duration',
    'language',
    'target_audience',
    'tone',
    'hook',
    'narration',
    'scenes',
    'youtube_title',
    'youtube_description',
    'youtube_tags',
    'thumbnail_prompt',
  ],
};

export interface GenerateScriptInput {
  title: string;
  description?: string;
  category?: ContentCategory;
  targetAudience?: string;
  language?: string;
  tone?: string;
  duration?: number;
  motionStyle?: MotionStyle;
  createdBy?: string;
}

export async function generateVideoScript(input: GenerateScriptInput): Promise<ScriptRecord> {
  const ai = createGeminiClient();
  const contentId = generateUniqueContentId('SCR');
  const cleanTitle = input.title.trim();
  const cleanDesc = (input.description || '').trim();
  const explicitDuration =
    typeof input.duration === 'number' && Number.isFinite(input.duration)
      ? Math.max(15, Math.min(180, Math.round(input.duration)))
      : null;

  const systemInstruction = `You are a senior YouTube Shorts scriptwriter and motion-graphics storyboard director.
The creator gives you ONLY a video title and an optional short description. You must automatically infer and generate EVERY production detail into valid structured JSON for a vertical 9:16 (1080x1920) YouTube Shorts video.

Rules:
1. Auto-detect language from the title and description (for example, write strictly in Indonesian if the input is Indonesian, or English if English; default to Indonesian if ambiguous). Set the "language" field accordingly.
2. Automatically select the best matching "category" from: ${CONTENT_CATEGORIES.join(', ')}.
3. Automatically select the best matching "motion_style" from: ${MOTION_STYLES.join(', ')}.
4. Automatically determine the best "target_audience" and "tone" for the topic.
5. Choose an optimal YouTube Shorts "duration" in seconds (between 30 and 60 seconds; default 60 unless the description specifies another duration between 15 and 180 seconds).
6. Write hook, narration, scene narration, main_text, supporting_text, youtube_title, and youtube_description strictly in the chosen language.
7. Keep main_text punchy (2-6 words max) and supporting_text concise (3-8 words) so they fit cleanly on a 1080x1920 vertical screen.
8. Produce 4 to 8 contiguous scenes whose start_time begins at 0 and final end_time equals EXACTLY the chosen duration.
9. Every scene must specify clear visual_description, animation_style aligned with the chosen motion_style, transition, background, and sound_effect.
10. Never return empty fields, markdown fences, or code—return complete valid JSON matching the schema.`;

  const optionalHints = [
    input.category ? `- preferred_category: ${input.category}` : null,
    input.motionStyle ? `- preferred_motion_style: ${input.motionStyle}` : null,
    input.language ? `- preferred_language: ${input.language}` : null,
    explicitDuration ? `- preferred_duration_seconds: ${explicitDuration}` : null,
    input.targetAudience ? `- preferred_target_audience: ${input.targetAudience}` : null,
    input.tone ? `- preferred_tone: ${input.tone}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = `Generate a complete YouTube Shorts script, production settings, motion-graphics storyboard, and YouTube metadata from this creator brief:
- content_id: ${contentId}
- title: ${cleanTitle}
- description: ${cleanDesc || '(No extra description provided — infer the richest angle from the title.)'}
- format: YouTube Shorts (1080x1920, 9:16)${optionalHints ? `\n${optionalHints}` : ''}`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: scriptResponseSchema,
      },
    })
  );

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response. Please try generating again.');
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned invalid JSON. Please regenerate the script.');
  }

  const resolvedDuration = explicitDuration
    ?? Math.max(15, Math.min(180, Math.round(Number(parsed.duration) || 60)));

  const validCategory: ContentCategory = CONTENT_CATEGORIES.includes(parsed.category)
    ? (parsed.category as ContentCategory)
    : input.category || 'Education';

  const validMotionStyle: MotionStyle = MOTION_STYLES.includes(parsed.motion_style)
    ? (parsed.motion_style as MotionStyle)
    : input.motionStyle || 'Mixed Motion Graphics';

  const rawScenes: StoryboardScene[] = Array.isArray(parsed.scenes)
    ? parsed.scenes.map((s: any, idx: number) => ({
        scene_id: idx + 1,
        start_time: Number(s?.start_time ?? idx * 10),
        end_time: Number(s?.end_time ?? (idx + 1) * 10),
        narration: String(s?.narration || '').trim(),
        main_text: String(s?.main_text || '').trim(),
        supporting_text: String(s?.supporting_text || '').trim(),
        visual_description: String(s?.visual_description || '').trim(),
        animation_style: String(s?.animation_style || validMotionStyle).trim(),
        transition: String(s?.transition || 'Cut').trim(),
        background: String(s?.background || 'Dark minimalist slate backdrop').trim(),
        sound_effect: String(s?.sound_effect || 'Subtle transition whoosh').trim(),
      }))
    : [];

  if (rawScenes.length === 0) {
    throw new Error('Gemini response did not include any storyboard scenes. Please try again.');
  }

  // Enforce exact combined duration === resolvedDuration
  const balancedScenes = rebalanceSceneTimings(rawScenes, resolvedDuration);
  const now = new Date().toISOString();

  return {
    content_id: contentId,
    topic: String(parsed.topic || cleanTitle).trim(),
    category: validCategory,
    duration: resolvedDuration,
    language: String(parsed.language || input.language || 'Indonesian').trim(),
    hook: String(parsed.hook || balancedScenes[0]?.narration || '').trim(),
    narration: String(
      parsed.narration || balancedScenes.map((s) => s.narration).join(' ')
    ).trim(),
    scenes: balancedScenes,
    youtube_title: String(parsed.youtube_title || cleanTitle).trim().slice(0, 100),
    youtube_description: String(parsed.youtube_description || cleanDesc).trim(),
    youtube_tags: Array.isArray(parsed.youtube_tags)
      ? parsed.youtube_tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 15)
      : [],
    thumbnail_prompt: String(parsed.thumbnail_prompt || '').trim(),
    motion_style: validMotionStyle,
    target_audience: String(
      parsed.target_audience || input.targetAudience || 'Penonton YouTube Shorts'
    ).trim(),
    tone: String(parsed.tone || input.tone || 'Informatif, padat, dan menarik').trim(),
    created_at: now,
    updated_at: now,
    created_by: input.createdBy || 'Team Member',
    synced_to_sheet: false,
  };
}

export async function regenerateStoryboardScene(input: {
  topic: string;
  language: string;
  motionStyle: MotionStyle;
  scene: StoryboardScene;
  instruction?: string;
}): Promise<StoryboardScene> {
  const ai = createGeminiClient();
  const prompt = `Regenerate scene #${input.scene.scene_id} (${input.scene.start_time}s to ${input.scene.end_time}s) for a YouTube Shorts video about "${input.topic}".
Language: ${input.language}
Motion style: ${input.motionStyle}
Current scene narration: ${input.scene.narration}
User direction: ${input.instruction || 'Make the visual hook and on-screen text sharper and more engaging.'}
Keep scene_id=${input.scene.scene_id}, start_time=${input.scene.start_time}, end_time=${input.scene.end_time} unchanged.`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'Return a single complete storyboard scene JSON matching the exact schema. Never return code or markdown.',
        responseMimeType: 'application/json',
        responseSchema: sceneSchema,
      },
    })
  );

  const rawText = (response.text ?? '').trim();
  const parsed = JSON.parse(rawText);
  return {
    scene_id: input.scene.scene_id,
    start_time: input.scene.start_time,
    end_time: input.scene.end_time,
    narration: String(parsed.narration || input.scene.narration).trim(),
    main_text: String(parsed.main_text || input.scene.main_text).trim(),
    supporting_text: String(parsed.supporting_text || input.scene.supporting_text).trim(),
    visual_description: String(parsed.visual_description || input.scene.visual_description).trim(),
    animation_style: String(parsed.animation_style || input.motionStyle).trim(),
    transition: String(parsed.transition || input.scene.transition).trim(),
    background: String(parsed.background || input.scene.background).trim(),
    sound_effect: String(parsed.sound_effect || input.scene.sound_effect).trim(),
  };
}
