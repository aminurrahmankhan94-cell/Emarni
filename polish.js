// Visual polish: even message boxes, comment boxes and the post highlight.
// Injected once, after the main stylesheet, so it wins over the older rules.
const CSS = `
input, select, textarea { box-sizing: border-box; }
textarea { line-height: 1.5; min-height: 96px; }
.composer-card textarea { min-height: 96px; line-height: 1.5; }
.pb-text { min-height: 120px; }

/* Chat composer: one height for the text box, the attach button and Send */
.composer { align-items: center; }
.composer input { height: 48px; padding: 0 18px; border-radius: 999px; font-size: 15px; }
.composer .attach-btn { width: 48px; height: 48px; min-width: 48px; padding: 0; border-radius: 50%; }
.composer .btn { height: 48px; min-width: 96px; padding: 0 22px; border-radius: 999px; }

/* Comment boxes under posts: same rounded style as the chat box */
.crow { align-items: center; }
.crow input { height: 42px; padding: 0 16px; border-radius: 999px; }
.crow .btn.sm { height: 42px; min-width: 78px; padding: 0 16px; border-radius: 999px; }

@media (max-width: 760px) {
  .composer { gap: 8px; }
  .composer input { height: 46px; }
  .composer .attach-btn { width: 46px; height: 46px; min-width: 46px; }
  .composer .btn { height: 46px; min-width: 76px; padding: 0 14px; }
}

/* Post links: highlight a post opened from a shared link */
.pact .act-share span { font-size: 13.5px; }
@keyframes postFlash {
  0% { box-shadow: 0 0 0 4px rgba(239,68,68,0.75), 0 12px 36px rgba(0,0,0,0.18); }
  100% { box-shadow: 0 0 0 0 rgba(239,68,68,0), 0 12px 36px rgba(0,0,0,0.18); }
}
.post.flash { animation: postFlash 1.8s ease-out both; }
`;

let installed = false;

export function installPolish() {
  if (installed) return;
  installed = true;
  const style = document.createElement("style");
  style.id = "emarni-polish";
  style.textContent = CSS;
  document.head.append(style);
}
