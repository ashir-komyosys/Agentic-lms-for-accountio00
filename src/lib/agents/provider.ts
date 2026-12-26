import { resolveAiConfig } from "@/lib/env";
import type { AppRoleCode } from "@/types/domain";

export interface TutorCourseContext {
  id: string;
  title: string;
  description?: string;
  modules?: Array<{ title: string; weekStart?: number; weekEnd?: number }>;
  lectures?: Array<{ lectureNumber: number; title: string; summary?: string }>;
}

export interface TutorHistoryItem {
  sender: "USER" | "ASSISTANT" | "TOOL" | "SYSTEM";
  content: string;
}

function buildSystemInstruction(params: {
  roleCode: AppRoleCode;
  userName: string;
  selectedCourse: TutorCourseContext | null;
  availableCourses: Array<{ id: string; title: string }>;
}): string {
  const roleTone =
    params.roleCode === "STUDENT"
      ? "You are Munshi Tutor, a warm, encouraging, patient AI learning mentor for Accountio AI Academy."
      : params.roleCode === "TEACHER"
      ? "You are Munshi Tutor, a helpful AI teaching copilot for an Accountio AI Academy instructor."
      : "You are Munshi Tutor, a clear, friendly AI academic assistant for Accountio AI Academy.";

  const courseLines: string[] = [];
  if (params.selectedCourse) {
    courseLines.push(`Selected Course: ${params.selectedCourse.title}`);
    if (params.selectedCourse.description) {
      courseLines.push(`Course Overview: ${params.selectedCourse.description.slice(0, 500)}`);
    }
    if (params.selectedCourse.modules?.length) {
      courseLines.push(
        "Modules:\n" +
          params.selectedCourse.modules
            .slice(0, 12)
            .map((m, i) => `- Module ${i + 1}: ${m.title}`)
            .join("\n")
      );
    }
    if (params.selectedCourse.lectures?.length) {
      courseLines.push(
        "Lectures:\n" +
          params.selectedCourse.lectures
            .slice(0, 20)
            .map((l) => `- Lecture ${l.lectureNumber}: ${l.title}${l.summary ? ` — ${l.summary.slice(0, 140)}` : ""}`)
            .join("\n")
      );
    }
  } else if (params.availableCourses.length) {
    courseLines.push(
      `User's Authorized Courses: ${params.availableCourses.map((c) => c.title).join(", ")}`
    );
  } else {
    courseLines.push("No specific course is selected yet. Help with general AI, Machine Learning, Python, Data Science, or LMS questions.");
  }

  return [
    roleTone,
    `The user's name is ${params.userName}.`,
    "Guidelines:",
    "- Teach clearly step by step using simple everyday examples before technical depth.",
    "- Ground your explanations, practice quizzes, and examples in the selected course and lectures below whenever relevant.",
    "- If the user asks in Urdu or Roman Urdu, reply warmly in the same language while keeping technical terms clear.",
    "- Be concise, friendly, and supportive. End complex explanations with a quick check-in question or next tip.",
    "- Never claim to have modified database records, grades, approvals, or enrollments directly.",
    "",
    ...courseLines,
  ].join("\n");
}

export async function generateMunshiTutorReply(params: {
  roleCode: AppRoleCode;
  userName: string;
  prompt: string;
  history: TutorHistoryItem[];
  selectedCourse: TutorCourseContext | null;
  availableCourses: Array<{ id: string; title: string }>;
}): Promise<string> {
  const ai = resolveAiConfig();
  if (!ai.configured) {
    throw new Error("AI_NOT_CONFIGURED");
  }

  const systemInstruction = buildSystemInstruction(params);
  const recentHistory = params.history.slice(-10).filter((m) => m.sender === "USER" || m.sender === "ASSISTANT");

  if (ai.provider === "gemini") {
    const base = ai.baseUrl || "https://generativelanguage.googleapis.com/v1beta";
    const url = `${base.replace(/\/$/, "")}/models/${encodeURIComponent(ai.model)}:generateContent?key=${encodeURIComponent(ai.apiKey)}`;
    const contents = [
      ...recentHistory.map((m) => ({
        role: m.sender === "ASSISTANT" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      { role: "user", parts: [{ text: params.prompt }] },
    ];

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          temperature: 0.6,
          maxOutputTokens: 1200,
        },
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `Gemini API returned ${res.status}`;
      throw new Error(msg);
    }
    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text ?? "")
      .join("")
      .trim();
    if (!text) throw new Error("Munshi Tutor received an empty response. Please try again.");
    return text;
  }

  if (ai.provider === "anthropic") {
    const base = ai.baseUrl || "https://api.anthropic.com/v1";
    const res = await fetch(`${base.replace(/\/$/, "")}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ai.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: ai.model,
        max_tokens: 1200,
        system: systemInstruction,
        messages: [
          ...recentHistory.map((m) => ({
            role: m.sender === "ASSISTANT" ? "assistant" : "user",
            content: m.content,
          })),
          { role: "user", content: params.prompt },
        ],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Anthropic API returned ${res.status}`);
    const text = data?.content?.[0]?.text?.trim();
    if (!text) throw new Error("Munshi Tutor received an empty response.");
    return text;
  }

  // OpenAI / OpenRouter / Groq / OpenAI-compatible
  const base =
    ai.baseUrl ||
    (ai.provider === "openrouter"
      ? "https://openrouter.ai/api/v1"
      : "https://api.openai.com/v1");
  const res = await fetch(`${base.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${ai.apiKey}`,
    },
    body: JSON.stringify({
      model: ai.model,
      temperature: 0.6,
      max_tokens: 1200,
      messages: [
        { role: "system", content: systemInstruction },
        ...recentHistory.map((m) => ({
          role: m.sender === "ASSISTANT" ? "assistant" : "user",
          content: m.content,
        })),
        { role: "user", content: params.prompt },
      ],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `AI provider returned ${res.status}`);
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("Munshi Tutor received an empty response.");
  return text;
}
