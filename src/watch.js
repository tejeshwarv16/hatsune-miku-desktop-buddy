// What she knows about your work, as words: the windows you used, and when a remark is due.

const clip = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);
const named = ({ app, title }) => `${app}${title ? `, window title "${clip(title.replace(/["\n]/g, ' '), 120)}"` : ''}`;
// A remark out of the blue would be embarrassing here.
const MEETING = /\b(zoom|teams|webex|skype|google meet|meet|whereby|obs(64)?|presenter view|slide show)\b/i;

/** Keeps the last few windows with how long each was in front. */
export function diary() {
  let list = [];
  return {
    /** `front`: { app, title } of the window in front; nothing when there is none or it is private. */
    note(front, now) {
      const last = list.at(-1);
      if (!front?.app) return;
      if (last && last.app === front.app && last.title === front.title) last.until = now;
      else list.push({ app: front.app, title: front.title, since: now, until: now });
      list = list.slice(-6);
    },
    /** For a remark by herself, or nothing if there is nothing to say or it is no good moment. */
    remark(now, picture) {
      const last = list.at(-1);
      if (!last || now - last.until > 60000 || MEETING.test(`${last.app} ${last.title}`)) return '';
      const minutes = (x) => Math.max(1, Math.round((x.until - x.since) / 60000));
      const before = list.slice(0, -1).filter((x) => x.until - x.since > 45000).slice(-3).map((x) => `${named(x)} (${minutes(x)} min)`);
      return `(The user is busy and hasn't said anything. In front on their screen for ${minutes(last)} min: ${named(last)}.${before.length ? ` Before that: ${before.join('; ')}.` : ''}${picture ? ' The picture shows that window.' : ''} You are looking over their shoulder: say one short thing about exactly this, two sentences at most. Tease, cheer them on, wonder aloud or ask something, in whatever mood it puts you. Don't repeat an earlier remark, don't read the title out, and do nothing on the PC.)`;
    },
  };
}

/** The line that goes along with everything you say to her. */
export const around = (front) => (front?.app ? `(In front on the user's screen: ${named(front)}.)` : '');

/**
 * Where she can be: on top of the window in use if there is room above it, else on the edge of the taskbar.
 * `need` is how many pixels she needs above the edge at full size; with less she gets smaller, down to half.
 */
export function ledge(place, room, need) {
  const floor = { y: room.y + room.height, left: room.x, right: room.x + room.width, small: 1, window: false };
  if (!place || place.full || place.right - place.left < 400) return floor;
  const space = place.top - room.y, left = Math.max(place.left, room.x), right = Math.min(place.right, room.x + room.width);
  if (space < need * 0.5 || place.top > room.y + room.height - 40 || right - left < 250) return floor;
  return { y: place.top, left, right, small: Math.min(1, space / need), window: true };
}
