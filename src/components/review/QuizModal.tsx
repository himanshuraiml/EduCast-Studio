import { useState } from "react";
import type { QuizCheckpoint, QuizOption } from "../../types";

interface QuizModalProps {
  initialCheckpoint?: QuizCheckpoint | null;
  timestampMs: number;
  onSave: (checkpoint: QuizCheckpoint) => void;
  onDelete?: (id: string) => void;
  onClose: () => void;
}

function fmt(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "00:00:00";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  return `${String(h).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function QuizModal({
  initialCheckpoint,
  timestampMs,
  onSave,
  onDelete,
  onClose,
}: QuizModalProps) {
  const [title, setTitle] = useState(initialCheckpoint?.title || "Knowledge Check");
  const [question, setQuestion] = useState(initialCheckpoint?.question || "");
  const [type, setType] = useState<"multiple-choice" | "true-false">(
    initialCheckpoint?.type || "multiple-choice"
  );
  const [explanation, setExplanation] = useState(initialCheckpoint?.explanation || "");
  const [requireCorrect, setRequireCorrect] = useState(
    initialCheckpoint ? initialCheckpoint.requireCorrect : true
  );
  const [allowRetry, setAllowRetry] = useState(
    initialCheckpoint ? initialCheckpoint.allowRetry : true
  );

  const [options, setOptions] = useState<QuizOption[]>(() => {
    if (initialCheckpoint?.options && initialCheckpoint.options.length > 0) {
      return initialCheckpoint.options;
    }
    return [
      { id: crypto.randomUUID(), text: "", isCorrect: true },
      { id: crypto.randomUUID(), text: "", isCorrect: false },
    ];
  });

  const handleTypeChange = (newType: "multiple-choice" | "true-false") => {
    setType(newType);
    if (newType === "true-false") {
      setOptions([
        { id: crypto.randomUUID(), text: "True", isCorrect: true },
        { id: crypto.randomUUID(), text: "False", isCorrect: false },
      ]);
    } else {
      setOptions([
        { id: crypto.randomUUID(), text: "Option A", isCorrect: true },
        { id: crypto.randomUUID(), text: "Option B", isCorrect: false },
      ]);
    }
  };

  const handleOptionTextChange = (id: string, text: string) => {
    setOptions((opts) => opts.map((o) => (o.id === id ? { ...o, text } : o)));
  };

  const handleSetCorrectOption = (id: string) => {
    setOptions((opts) => opts.map((o) => ({ ...o, isCorrect: o.id === id })));
  };

  const handleAddOption = () => {
    if (options.length >= 6) return;
    setOptions((opts) => [
      ...opts,
      { id: crypto.randomUUID(), text: "", isCorrect: false },
    ]);
  };

  const handleRemoveOption = (id: string) => {
    if (options.length <= 2) return;
    setOptions((opts) => {
      const remaining = opts.filter((o) => o.id !== id);
      // Ensure at least one option is marked correct
      if (!remaining.some((o) => o.isCorrect)) {
        remaining[0].isCorrect = true;
      }
      return remaining;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;

    // Validate options
    const validOptions = options.map((opt) => ({
      ...opt,
      text: opt.text.trim() || "Option",
    }));

    if (!validOptions.some((o) => o.isCorrect)) {
      validOptions[0].isCorrect = true;
    }

    const checkpoint: QuizCheckpoint = {
      id: initialCheckpoint?.id || crypto.randomUUID(),
      timestampMs: initialCheckpoint?.timestampMs ?? timestampMs,
      title: title.trim() || "Knowledge Check",
      question: question.trim(),
      type,
      options: validOptions,
      explanation: explanation.trim() || undefined,
      requireCorrect,
      allowRetry,
    };

    onSave(checkpoint);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-[var(--g1)] border border-[var(--ln)] rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden text-[var(--t0)] animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--ln)] bg-[var(--g2)]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--sel-w)] text-[var(--sel)] flex items-center justify-center border border-[var(--sel-l)]">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <h2 className="text-base font-semibold text-[var(--t0)]">
                {initialCheckpoint ? "Edit Quiz Checkpoint" : "New In-Video Quiz Checkpoint"}
              </h2>
              <p className="text-xs text-[var(--t2)]">
                Triggered at <span className="text-[var(--sel)] font-mono font-medium">{fmt(initialCheckpoint?.timestampMs ?? timestampMs)}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-[var(--t2)] hover:text-[var(--t0)] p-1 rounded-lg hover:bg-[var(--g3)] transition"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--t1)] mb-1.5">
              Checkpoint Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Quick Check: Cellular Respiration"
              className="w-full bg-[var(--g2)] border border-[var(--ln)] rounded-lg px-3 py-2 text-sm text-[var(--t0)] placeholder-[var(--t3)] focus:outline-none focus:border-[var(--sel)] focus:ring-1 focus:ring-[var(--sel)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--t1)] mb-1.5">
                Question Type
              </label>
              <div className="flex bg-[var(--g2)] p-1 rounded-lg border border-[var(--ln)]">
                <button
                  type="button"
                  onClick={() => handleTypeChange("multiple-choice")}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition ${
                    type === "multiple-choice"
                      ? "bg-[var(--sel)] text-white shadow"
                      : "text-[var(--t2)] hover:text-[var(--t0)]"
                  }`}
                >
                  Multiple Choice
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange("true-false")}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition ${
                    type === "true-false"
                      ? "bg-[var(--sel)] text-white shadow"
                      : "text-[var(--t2)] hover:text-[var(--t0)]"
                  }`}
                >
                  True / False
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--t1)] mb-1.5">
                Progression Rules
              </label>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-xs text-[var(--t2)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireCorrect}
                    onChange={(e) => setRequireCorrect(e.target.checked)}
                    className="rounded border-[var(--ln)] text-[var(--sel)] focus:ring-[var(--sel)] bg-[var(--g2)]"
                  />
                  <span>Require correct answer to resume</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-[var(--t2)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowRetry}
                    onChange={(e) => setAllowRetry(e.target.checked)}
                    className="rounded border-[var(--ln)] text-[var(--sel)] focus:ring-[var(--sel)] bg-[var(--g2)]"
                  />
                  <span>Allow student to retry</span>
                </label>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--t1)] mb-1.5">
              Question Prompt <span className="text-[var(--tally)]">*</span>
            </label>
            <textarea
              required
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Enter the question to ask learners..."
              className="w-full bg-[var(--g2)] border border-[var(--ln)] rounded-lg px-3 py-2 text-sm text-[var(--t0)] placeholder-[var(--t3)] focus:outline-none focus:border-[var(--sel)] focus:ring-1 focus:ring-[var(--sel)] resize-none"
            />
          </div>

          {/* Options */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-[var(--t1)]">
                Answer Options <span className="text-[var(--t3)] text-[11px]">(Select the correct radio button)</span>
              </label>
              {type === "multiple-choice" && options.length < 6 && (
                <button
                  type="button"
                  onClick={handleAddOption}
                  className="text-xs text-[var(--sel)] hover:underline font-medium flex items-center gap-1"
                >
                  + Add Option
                </button>
              )}
            </div>

            <div className="space-y-2">
              {options.map((opt, idx) => (
                <div
                  key={opt.id}
                  className={`flex items-center gap-2 p-2 rounded-lg border transition ${
                    opt.isCorrect
                      ? "bg-[var(--good-wash)] border-[var(--good)]"
                      : "bg-[var(--g2)] border-[var(--ln)]"
                  }`}
                >
                  <input
                    type="radio"
                    name="correct-option"
                    checked={opt.isCorrect}
                    onChange={() => handleSetCorrectOption(opt.id)}
                    className="w-4 h-4 text-[var(--good)] focus:ring-[var(--good)] bg-[var(--g2)] border-[var(--ln)] cursor-pointer"
                    title="Mark as correct answer"
                  />
                  <input
                    type="text"
                    value={opt.text}
                    disabled={type === "true-false"}
                    onChange={(e) => handleOptionTextChange(opt.id, e.target.value)}
                    placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                    className="flex-1 bg-transparent border-none text-sm text-[var(--t0)] focus:outline-none placeholder-[var(--t3)]"
                  />
                  {type === "multiple-choice" && options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveOption(opt.id)}
                      className="text-[var(--t3)] hover:text-[var(--tally)] p-1 transition"
                      title="Remove option"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Explanation Feedback */}
          <div>
            <label className="block text-xs font-medium text-[var(--t1)] mb-1.5">
              Explanation & Feedback <span className="text-[var(--t3)] text-[11px]">(Optional)</span>
            </label>
            <textarea
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Displayed to the student after answering..."
              className="w-full bg-[var(--g2)] border border-[var(--ln)] rounded-lg px-3 py-2 text-xs text-[var(--t0)] placeholder-[var(--t3)] focus:outline-none focus:border-[var(--sel)] focus:ring-1 focus:ring-[var(--sel)] resize-none"
            />
          </div>

          {/* Actions */}
          <div className="pt-3 border-t border-[var(--ln)] flex items-center justify-between">
            <div>
              {initialCheckpoint && onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(initialCheckpoint.id)}
                  className="px-3 py-1.5 text-xs text-[var(--tally)] hover:bg-[var(--tally-wash)] rounded-lg transition"
                >
                  Delete Checkpoint
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-[var(--t1)] hover:text-[var(--t0)] bg-[var(--g2)] hover:bg-[var(--g3)] border border-[var(--ln)] rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-[var(--sel)] hover:brightness-110 rounded-lg shadow-md transition"
              >
                Save Checkpoint
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
