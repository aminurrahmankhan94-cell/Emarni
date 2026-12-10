// About EMARNI: platform identity, architecture, data map and compliance notes.
import * as fb from "../../firebase.js";
import { $, esc, icon } from "../ui.js";

export const title = "About EMARNI";
export const sub = "Platform information, technology stack and data architecture.";

export function unmount() {}

export async function mount(view) {
  view.innerHTML = `
    <div class="card hero-card">
      <div class="logo-mark">E</div>
      <div>
        <h2>EMARNI</h2>
        <p>Social messaging, groups, posts, voice notes, WebRTC calls, marketplace pets and advertisements — built on Firebase Authentication and the Realtime Database only.</p>
        <small>Developer: Raflido Studios · Authorized admin: ${esc(fb.ADMIN_EMAIL)} · Version 10.0.0</small>
      </div>
    </div>
    <div class="two-col">
      <div class="card">
        <h3>${icon("device")}Technology stack</h3>
        <ul class="note-list">
          <li>Vanilla HTML, CSS and modular JavaScript — no build step, GitHub Pages compatible.</li>
          <li>Firebase Authentication for every sign-in; admin access verified by email + server rules.</li>
          <li>Firebase Realtime Database as the <b>only</b> database and small-media store.</li>
          <li>WebRTC for peer-to-peer audio/video; the database holds signalling and history metadata.</li>
          <li>Canvas image compression and conservative size caps before database writes.</li>
        </ul>
      </div>
      <div class="card">
        <h3>${icon("shield")}Compliance notes</h3>
        <ul class="note-list">
          <li>Firebase Cloud Storage, Firestore and third-party file hosts are not used.</li>
          <li>No passwords, API keys or admin secrets are written into frontend files.</li>
          <li>Payments are never marked verified automatically; human review required.</li>
          <li>Pet adoption listings are free-only; no sales or payment features.</li>
          <li>Calls are not recorded; no audio or video payload enters the database.</li>
          <li>Exports exclude credentials, tokens and private authentication fields.</li>
        </ul>
      </div>
    </div>
    <div class="card">
      <h3>${icon("dot")}Principal database paths</h3>
      <div class="path-grid">
        ${[
          ["users / userAccounts / userDirectory", "Profiles and public directory"],
          ["friendships / friendRequests", "Social graph"],
          ["privateRooms / groupMessages / groups", "Conversations"],
          ["posts / postComments / postLikes", "Feed and reactions"],
          ["adRequests / ads", "Advertisement workflow"],
          ["adoptions / adoptionRequests", "Free pet adoption"],
          ["reports / moderation / moderationArchive", "Moderation"],
          ["mediaLibrary", "Compressed images and short audio"],
          ["callRooms / callHistory", "Signalling and metadata"],
          ["presence", "Online status via onDisconnect"],
          ["adminSettings / adminThemes / adminAudit", "Console configuration and logs"],
          ["admins", "Server-enforced admin allowlist"]
        ].map(([p, d]) => `<div class="path-row"><code>${esc(p)}</code><small>${esc(d)}</small></div>`).join("")}
      </div>
    </div>`;
}
