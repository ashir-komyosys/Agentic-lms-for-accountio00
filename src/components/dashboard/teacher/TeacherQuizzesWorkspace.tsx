"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { HelpCircle, Search } from "lucide-react";
import {
  AlertBanner,
  Card,
  PageHeader,
  SectionHeader,
  StatusBadge,
} from "@/components/ui/primitives";

type Question = {
  id: string;
  courseId: string;
  topic: string;
  difficulty: string;
  questionType: string;
  prompt: string;
  marks: number;
  correctAnswer?: string;
  explanation?: string;
  learningObjective?: string;
  options?: Array<{ key: string; text: string; isCorrect: boolean }>;
};
type Course = { id: string; title: string };
type Batch = { id: string; name: string; courseId: string; teacherIds: string[] };
type Lecture = {
  id: string;
  title: string;
  courseId: string;
  lectureNumber: number;
  status: string;
};
type Quiz = {
  status?: "DRAFT" | "PUBLISHED";
  canManage?: boolean;
  canManageSettings?: boolean;
  id: string;
  title: string;
  batchId?: string;
  questionIds: string[];
  timeLimitMinutes: number;
  passingPercentage?: number;
  maxAttempts?: number;
  isMandatory: boolean;
};
type QuizAttempt = {
  id: string;
  quizId: string;
  quizTitle: string;
  studentId?: string;
  studentName?: string | null;
  studentEmail?: string | null;
  passed?: boolean | null;
  status: string;
  earnedMarks: number;
  totalMarks: number;
  scorePercentage: number | null;
  questions?: Array<{
    id: string;
    prompt: string;
    questionType: string;
    marks: number;
    answer: string;
  }>;
};

export function TeacherQuizzesWorkspace() {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [reviewScores, setReviewScores] = useState<Record<string, number>>({});
  const [reviewFeedback, setReviewFeedback] = useState<Record<string, string>>({});
  const [courseId, setCourseId] = useState("");
  const [topic, setTopic] = useState("");
  const [prompt, setPrompt] = useState("");
  const [optionLines, setOptionLines] = useState("A|Option A|yes\nB|Option B|no");
  const [questionType, setQuestionType] = useState("SINGLE_MCQ");
  const [difficulty, setDifficulty] = useState("MEDIUM");
  const [marks, setMarks] = useState(1);
  const [correctAnswer, setCorrectAnswer] = useState("");
  const [explanation, setExplanation] = useState("");
  const [learningObjective, setLearningObjective] = useState("");
  const [search, setSearch] = useState("");
  const [editingQuestion, setEditingQuestion] = useState("");
  const [live, setLive] = useState(false);
  const [availableFrom, setAvailableFrom] = useState("");
  const [availableUntil, setAvailableUntil] = useState("");
  const [quizTitle, setQuizTitle] = useState("");
  const [batchId, setBatchId] = useState("");
  const [lectureId, setLectureId] = useState("");
  const [timeLimit, setTimeLimit] = useState(20);
  const [passingPercentage, setPassingPercentage] = useState(70);
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [canManageSettings, setCanManageSettings] = useState(true);
  const [canReset, setCanReset] = useState(true);
  const [editingQuiz, setEditingQuiz] = useState<Quiz | null>(null);
  const [editTimeLimit, setEditTimeLimit] = useState(20);
  const [editPassing, setEditPassing] = useState(70);
  const [editMaxAttempts, setEditMaxAttempts] = useState(3);
  const [selectedQuestions, setSelectedQuestions] = useState<string[]>([]);
  const [mandatory, setMandatory] = useState(true);
  const [message, setMessage] = useState("");

  const reload = useCallback(async () => {
    const response = await fetch("/api/v1/quizzes", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) {
      setMessage(data.message ?? data.error);
      return;
    }
    setLive(data.source === "supabase");
    setCanManageSettings(data.canManageSettings !== false);
    setCanReset(data.canReset !== false);
    setQuestions(data.questions);
    setQuizzes(data.quizzes);
    setAttempts(data.attempts);
    setCourses(data.courses);
    setBatches(data.batches);
    setLectures(data.lectures);
    setCourseId((value) => value || data.courses[0]?.id || "");
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const post = async (body: unknown) => {
    const response = await fetch("/api/v1/quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? data.error ?? "Operation failed.");
    return data;
  };

  const createQuestion = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const options = ["SINGLE_MCQ", "MULTIPLE_MCQ", "TRUE_FALSE"].includes(questionType)
        ? optionLines
            .split("\n")
            .map((line) => {
              const [key, text, correct] = line.split("|");
              return {
                key: key?.trim(),
                text: text?.trim(),
                isCorrect: correct?.trim().toLowerCase() === "yes",
              };
            })
            .filter((item) => item.key && item.text)
        : [];
      const values = {
        courseId,
        topic,
        difficulty,
        questionType,
        prompt,
        marks,
        options,
        correctAnswer,
        explanation,
        learningObjective,
      };
      await post(
        editingQuestion
          ? { action: "edit_question", questionId: editingQuestion, ...values }
          : { action: "create_question", ...values }
      );
      setMessage(
        editingQuestion ? "Question updated." : "Question saved to the persistent bank."
      );
      setEditingQuestion("");
      setTopic("");
      setPrompt("");
      setCorrectAnswer("");
      setExplanation("");
      setLearningObjective("");
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save question.");
    }
  };

  const operateQuestion = async (
    action: "duplicate_question" | "archive_question",
    questionId: string
  ) => {
    try {
      await post({ action, questionId });
      setMessage(action === "duplicate_question" ? "Question duplicated." : "Question archived.");
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Question action failed.");
    }
  };

  const loadQuestionForEdit = (question: Question) => {
    setEditingQuestion(question.id);
    setCourseId(question.courseId);
    setTopic(question.topic);
    setPrompt(question.prompt);
    setQuestionType(question.questionType);
    setDifficulty(question.difficulty);
    setMarks(question.marks);
    setCorrectAnswer(question.correctAnswer ?? "");
    setExplanation(question.explanation ?? "");
    setLearningObjective(question.learningObjective ?? "");
    setOptionLines(
      (question.options ?? [])
        .map((option) => `${option.key}|${option.text}|${option.isCorrect ? "yes" : "no"}`)
        .join("\n")
    );
  };

  const gradeAttempt = async (event: FormEvent, attempt: QuizAttempt) => {
    event.preventDefault();
    try {
      const reviewQuestions = (attempt.questions ?? []).filter((item) =>
        ["SUBJECTIVE", "CODING", "SHORT_ANSWER"].includes(item.questionType)
      );
      const scores = Object.fromEntries(
        reviewQuestions.map((item) => [item.id, reviewScores[`${attempt.id}:${item.id}`] ?? 0])
      );
      await post({
        action: "grade_attempt",
        attemptId: attempt.id,
        scores,
        feedback: reviewFeedback[attempt.id] ?? "Reviewed.",
      });
      setMessage("Quiz result reviewed and published to the student.");
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not publish quiz review.");
    }
  };

  const changeStatus = async (quiz: Quiz) => {
    const archive = quiz.status === "PUBLISHED";
    if (archive && !window.confirm("Archive this quiz and remove it from the learning path?")) return;
    try {
      await post({ action: archive ? "archive_quiz" : "publish_quiz", quizId: quiz.id });
      await reload();
      setMessage(archive ? "Quiz archived." : "Quiz published.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update quiz."); }
  };

  const publishQuiz = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const result = await post({
        action: "create_quiz",
        ...(live && {
          status: (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "draft" ? "DRAFT" : "PUBLISHED",
          availableFrom: availableFrom ? new Date(availableFrom).toISOString() : undefined,
          availableUntil: availableUntil ? new Date(availableUntil).toISOString() : undefined,
        }),
        courseId,
        batchId,
        lectureId,
        title: quizTitle,
        instructions: "Answer each question before the timer expires.",
        timeLimitMinutes: timeLimit,
        ...(canManageSettings ? { passingPercentage, maxAttempts } : {}),
        isMandatory: mandatory,
        questionIds: selectedQuestions,
      });
      setMessage(result.quiz.status === "DRAFT" ? "Draft saved." : "Quiz published for enrolled students.");
      setAvailableFrom("");
      setAvailableUntil("");
      setQuizzes((current) => [result.quiz, ...current]);
      setQuizTitle("");
      setSelectedQuestions([]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not publish quiz.");
    }
  };

  const currentBatches = batches.filter((item) => item.courseId === courseId);
  const currentLectures = lectures.filter(
    (item) => item.courseId === courseId && item.status === "PUBLISHED"
  );
  const currentQuestions = questions.filter(
    (item) =>
      item.courseId === courseId &&
      `${item.prompt} ${item.topic} ${item.questionType}`
        .toLowerCase()
        .includes(search.toLowerCase())
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
        <PageHeader
          eyebrow="Assessment Design"
          title="Question Bank & Quiz Builder"
          description="Author multiple question formats, assemble timed quizzes linked to lectures, and review written or coding responses."
        />

        {message && <AlertBanner tone="info">{message}</AlertBanner>}

        <label className="acc-form-field max-w-md">
          Course
          <select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
            {courses.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>

        <div className="grid gap-5 xl:grid-cols-2">
          <Card className="p-5">
            <SectionHeader
              icon={<HelpCircle className="h-4 w-4" />}
              title={editingQuestion ? "Edit question" : "Create a question"}
            />
            <form onSubmit={createQuestion} className="mt-4 space-y-3">
              <div className="grid gap-2.5 sm:grid-cols-3">
                <select
                  value={questionType}
                  onChange={(e) => setQuestionType(e.target.value)}
                  className="h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                >
                  <option value="SINGLE_MCQ">Single answer MCQ</option>
                  <option value="MULTIPLE_MCQ">Multiple answer MCQ</option>
                  <option value="TRUE_FALSE">True or false</option>
                  <option value="NUMERICAL">Numerical</option>
                  <option value="SHORT_ANSWER">Short answer</option>
                  <option value="SUBJECTIVE">Subjective</option>
                  <option value="CODING">Coding</option>
                </select>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value)}
                  className="h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                >
                  <option value="EASY">Easy</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HARD">Hard</option>
                </select>
                <input
                  type="number"
                  min="0.25"
                  step="0.25"
                  value={marks}
                  onChange={(e) => setMarks(Number(e.target.value))}
                  className="h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                  aria-label="Marks"
                />
              </div>

              <input
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="h-[42px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                placeholder="Topic / category"
              />
              <textarea
                required
                minLength={5}
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs"
                placeholder="Question text"
              />

              {["SINGLE_MCQ", "MULTIPLE_MCQ", "TRUE_FALSE"].includes(questionType) && (
                <label className="acc-form-field">
                  Options: key | text | yes if correct
                  <textarea
                    rows={4}
                    value={optionLines}
                    onChange={(e) => setOptionLines(e.target.value)}
                    className="font-mono text-xs"
                  />
                </label>
              )}

              {questionType !== "SUBJECTIVE" && questionType !== "CODING" && (
                <input
                  value={correctAnswer}
                  onChange={(e) => setCorrectAnswer(e.target.value)}
                  className="h-[42px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                  placeholder="Correct answer (for numerical or short answer)"
                />
              )}
              <input
                value={learningObjective}
                onChange={(e) => setLearningObjective(e.target.value)}
                className="h-[42px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                placeholder="Learning objective"
              />
              <textarea
                rows={2}
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs"
                placeholder="Answer explanation"
              />

              <button className="h-11 w-full rounded-xl bg-[var(--primary)] text-xs font-bold text-white transition hover:bg-[var(--primary-hover)]">
                {editingQuestion ? "Save Question Changes" : "Save Question"}
              </button>
            </form>

            <div className="mt-6 border-t border-[var(--border)] pt-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold tabular-nums">
                  Question bank · {currentQuestions.length}
                </h3>
              </div>
              <div className="relative mt-2.5">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 text-xs"
                  placeholder="Search questions and topics"
                />
              </div>

              <div className="acc-scroll mt-3 max-h-64 space-y-2 overflow-auto">
                {currentQuestions.map((question) => (
                  <article
                    key={question.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs"
                  >
                    <div className="flex gap-2.5">
                      <input
                        type="checkbox"
                        checked={selectedQuestions.includes(question.id)}
                        onChange={(e) =>
                          setSelectedQuestions((current) =>
                            e.target.checked
                              ? [...current, question.id]
                              : current.filter((id) => id !== question.id)
                          )
                        }
                        className="mt-0.5 h-4 w-4 rounded accent-[var(--primary)]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[var(--text-primary)]">{question.prompt}</p>
                        <span className="mt-0.5 block text-[var(--text-muted)] tabular-nums">
                          {question.topic} · {question.questionType} · {question.difficulty} ·{" "}
                          {question.marks} marks
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 flex gap-2 pl-6">
                      <button
                        type="button"
                        onClick={() => loadQuestionForEdit(question)}
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void operateQuestion("duplicate_question", question.id)}
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-semibold"
                      >
                        Duplicate
                      </button>
                      <button
                        type="button"
                        onClick={() => void operateQuestion("archive_question", question.id)}
                        className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger-bg)] px-2.5 py-1 font-semibold text-[var(--danger)]"
                      >
                        Archive
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeader title="Build and publish quiz" />
            <form onSubmit={publishQuiz} className="mt-4 space-y-3">
              <input
                required
                minLength={3}
                value={quizTitle}
                onChange={(e) => setQuizTitle(e.target.value)}
                className="h-[42px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                placeholder="Quiz title"
              />
              <select
                required
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                className="h-[42px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
              >
                <option value="">Select assigned batch</option>
                {currentBatches.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <select
                required
                value={lectureId}
                onChange={(e) => setLectureId(e.target.value)}
                className="h-[42px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
              >
                <option value="">Select published lecture</option>
                {currentLectures.map((item) => (
                  <option key={item.id} value={item.id}>
                    Lecture {item.lectureNumber}: {item.title}
                  </option>
                ))}
              </select>
              <div className="grid gap-2.5 sm:grid-cols-3">
                <label className="acc-form-field">
                  Time limit (min)
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={timeLimit}
                    onChange={(e) => setTimeLimit(Number(e.target.value))}
                  />
                </label>
                <label className="acc-form-field">
                  Passing %
                  <input
                    type="number"
                    min={0}
                    max={100}
                    disabled={!canManageSettings}
                    value={passingPercentage}
                    onChange={(e) => setPassingPercentage(Number(e.target.value))}
                  />
                </label>
                <label className="acc-form-field">
                  Retry limit
                  <input
                    type="number"
                    min={1}
                    max={100}
                    disabled={!canManageSettings}
                    value={maxAttempts}
                    onChange={(e) => setMaxAttempts(Number(e.target.value))}
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={mandatory}
                  onChange={(e) => setMandatory(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--primary)]"
                />
                Mandatory for progression
              </label>
              <p className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs text-[var(--text-secondary)]">
                Passing threshold and attempt limits are resolved from the centralized policy service when each student starts.
              </p>
              {live && <div className="grid gap-2 text-xs">
                <label className="acc-form-field">Opens (local time)<input type="datetime-local" value={availableFrom} onChange={e => setAvailableFrom(e.target.value)} /></label>
                <label className="acc-form-field">Closes (local time)<input type="datetime-local" value={availableUntil} onChange={e => setAvailableUntil(e.target.value)} /></label>
                <button type="submit" value="draft" disabled={!selectedQuestions.length || !batchId || !lectureId} className="h-10 rounded-xl border font-semibold">Save draft quiz</button>
              </div>}
              <button
                disabled={!selectedQuestions.length || !batchId || !lectureId}
                className="h-11 w-full rounded-xl bg-[var(--primary)] text-xs font-bold text-white transition hover:bg-[var(--primary-hover)] disabled:opacity-50"
              >
                Preview &amp; Publish · {selectedQuestions.length} questions
              </button>
            </form>

            <div className="mt-6 border-t border-[var(--border)] pt-5">
              <h3 className="text-sm font-bold tabular-nums">
                {live ? "Quizzes" : "Published quizzes"} · {quizzes.length}
              </h3>
              <div className="mt-2.5 space-y-2">
                {quizzes.map((quiz) => (
                  <div
                    key={quiz.id}
                    className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{quiz.title}{quiz.status === "DRAFT" ? " · Draft" : ""}</span>
                      <div className="flex flex-wrap items-center gap-2">
                        {(canManageSettings || quiz.canManageSettings) && (
                          <button
                            type="button"
                            className="underline"
                            onClick={() => {
                              setEditingQuiz(quiz);
                              setEditTimeLimit(quiz.timeLimitMinutes);
                              setEditPassing(quiz.passingPercentage ?? 70);
                              setEditMaxAttempts(quiz.maxAttempts ?? 3);
                            }}
                          >
                            Edit settings
                          </button>
                        )}
                        {live && quiz.canManage && (
                          <button type="button" className="underline" onClick={() => void changeStatus(quiz)}>
                            {quiz.status === "DRAFT" ? "Publish" : "Archive"}
                          </button>
                        )}
                        <StatusBadge tone="neutral">
                          {quiz.questionIds.length}Q · {quiz.timeLimitMinutes}m · {quiz.passingPercentage ?? 70}% pass · {quiz.maxAttempts ?? 3} tries
                        </StatusBadge>
                      </div>
                    </div>
                    {editingQuiz?.id === quiz.id && (
                      <div className="grid gap-2 border-t border-[var(--border)] pt-2 sm:grid-cols-4">
                        <label className="acc-form-field">
                          Time (m)
                          <input type="number" min={1} max={600} value={editTimeLimit} onChange={(e) => setEditTimeLimit(Number(e.target.value))} />
                        </label>
                        <label className="acc-form-field">
                          Pass %
                          <input type="number" min={0} max={100} value={editPassing} onChange={(e) => setEditPassing(Number(e.target.value))} />
                        </label>
                        <label className="acc-form-field">
                          Retry limit
                          <input type="number" min={1} max={100} value={editMaxAttempts} onChange={(e) => setEditMaxAttempts(Number(e.target.value))} />
                        </label>
                        <div className="flex items-end gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await post({
                                  action: "update_quiz",
                                  quizId: quiz.id,
                                  timeLimitMinutes: editTimeLimit,
                                  passingPercentage: editPassing,
                                  maxAttempts: editMaxAttempts,
                                });
                                setEditingQuiz(null);
                                setMessage("Quiz settings updated.");
                                await reload();
                              } catch (err) {
                                setMessage(err instanceof Error ? err.message : "Could not update quiz settings.");
                              }
                            }}
                            className="h-9 rounded-lg bg-[var(--primary)] px-3 font-semibold text-white"
                          >
                            Save
                          </button>
                          <button type="button" onClick={() => setEditingQuiz(null)} className="h-9 rounded-lg border border-[var(--border)] px-2.5 font-semibold">
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {canReset && attempts.some((item) => item.status === "GRADED" && item.passed === false && item.studentId) && (
              <div className="mt-6 border-t border-[var(--border)] pt-5">
                <h3 className="text-sm font-bold">Failed Quiz Attempts · Direct Reset</h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Grant extra retry attempts directly to students who failed.
                </p>
                <div className="mt-2.5 space-y-2">
                  {attempts
                    .filter((item) => item.status === "GRADED" && item.passed === false && item.studentId)
                    .map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs"
                      >
                        <div>
                          <b>{item.studentName ?? "Student"}</b>{" "}
                          {item.studentEmail && <span className="text-[var(--text-muted)]">({item.studentEmail})</span>}
                          <p className="text-[var(--text-muted)]">
                            {item.quizTitle} · {item.scorePercentage ?? 0}%
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await post({
                                action: "direct_reset",
                                quizId: item.quizId,
                                studentId: item.studentId,
                                grantedAttempts: 1,
                                reason: "Direct staff reset after failed attempt",
                              });
                              setMessage(`Granted +1 retry attempt to ${item.studentName ?? "student"}.`);
                              await reload();
                            } catch (err) {
                              setMessage(err instanceof Error ? err.message : "Could not reset quiz attempt.");
                            }
                          }}
                          className="rounded-lg bg-[var(--primary)] px-3 py-1.5 font-semibold text-white hover:bg-[var(--primary-hover)]"
                        >
                          Reset (+1 try)
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            )}

            <div className="mt-6 border-t border-[var(--border)] pt-5">
              <h3 className="text-sm font-bold tabular-nums">
                Written response review ·{" "}
                {attempts.filter((item) => item.status === "SUBMITTED").length}
              </h3>
              {attempts
                .filter((item) => item.status === "SUBMITTED")
                .map((attempt) => (
                  <form
                    key={attempt.id}
                    onSubmit={(event) => void gradeAttempt(event, attempt)}
                    className="mt-3 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5"
                  >
                    <b className="text-sm">{attempt.quizTitle}</b>
                    {(attempt.questions ?? [])
                      .filter((item) =>
                        ["SUBJECTIVE", "CODING", "SHORT_ANSWER"].includes(item.questionType)
                      )
                      .map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
                        >
                          <p className="text-xs font-semibold tabular-nums">
                            {item.prompt} · max {item.marks}
                          </p>
                          <p className="mt-2 whitespace-pre-wrap text-xs text-[var(--text-secondary)]">
                            Student answer: {item.answer || "(no answer)"}
                          </p>
                          <label className="acc-form-field mt-2 max-w-[140px]">
                            Marks
                            <input
                              required
                              type="number"
                              min="0"
                              max={item.marks}
                              step="0.25"
                              value={reviewScores[`${attempt.id}:${item.id}`] ?? 0}
                              onChange={(event) =>
                                setReviewScores((current) => ({
                                  ...current,
                                  [`${attempt.id}:${item.id}`]: Number(event.target.value),
                                }))
                              }
                            />
                          </label>
                        </div>
                      ))}
                    <textarea
                      required
                      value={reviewFeedback[attempt.id] ?? ""}
                      onChange={(event) =>
                        setReviewFeedback((current) => ({
                          ...current,
                          [attempt.id]: event.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs"
                      placeholder="Feedback for the learner"
                    />
                    <button className="h-10 w-full rounded-xl bg-[var(--success)] text-xs font-bold text-white">
                      Publish reviewed result
                    </button>
                  </form>
                ))}
            </div>
          </Card>
        </div>
      </div>
  );
}

export default TeacherQuizzesWorkspace;
