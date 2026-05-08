/**
 * frontend/src/components/ThinkingCard.tsx — 思维框架卡片
 */

import type { Decomposition } from "../types";

interface Props {
  decomposition: Decomposition;
}

export function ThinkingCard({ decomposition: d }: Props) {
  return (
    <div className="thinking-card">
      <div className="thinking-card-header">
        <span>💡</span>
        <span>思维框架</span>
      </div>

      {/* 理解 */}
      {d.understanding && (
        <div className="thinking-section">
          <div className="thinking-label">我的理解</div>
          <div className="thinking-content">{d.understanding}</div>
        </div>
      )}

      {/* 需要确认 */}
      {d.clarificationQuestions.length > 0 && (
        <div className="thinking-section">
          <div className="thinking-label">需要你确认</div>
          {d.clarificationQuestions.map((q, i) => (
            <div key={i} className="thinking-item">
              {i + 1}. {q}
            </div>
          ))}
        </div>
      )}

      {/* 关键维度 */}
      {d.dimensions.length > 0 && (
        <div className="thinking-section">
          <div className="thinking-label">关键维度</div>
          {d.dimensions.map((dim, i) => (
            <div key={i} className="dimension-card">
              <div className="dimension-name">{dim.name}</div>
              <div className="dimension-desc">{dim.description}</div>
              {dim.options.map((opt, j) => (
                <div key={j} className="dimension-option">{opt}</div>
              ))}
              {dim.recommendation && (
                <div className="dimension-rec">→ 建议：{dim.recommendation}</div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 约束条件 */}
      {d.constraints.length > 0 && (
        <div className="thinking-section">
          <div className="thinking-label">约束条件</div>
          <div className="thinking-content" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            {d.constraints.join("、")}
          </div>
        </div>
      )}

      {/* 建议下一步 */}
      {d.suggestedNextStep && (
        <div className="thinking-section">
          <div className="thinking-label">建议下一步</div>
          <div className="next-step">{d.suggestedNextStep}</div>
        </div>
      )}
    </div>
  );
}
