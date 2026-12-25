import Component from "../component.js";
import { LOCAL_ZONE, getZone, isLocalZone, utcToInput, inputToUtc } from "../../js/timezone.js";
import { clamp, splitMinutes } from "../../js/util.js";

const formatters = new Map(); // one formatter per zone, built on first use

/**
 * A date in full, the way a person reads it, on the clock of the zone dates are typed in.
 * @param {Date} date
 * @returns {string}
 */
function formatWhen(date) {
    const zone = getZone();
    if (!formatters.has(zone)) formatters.set(zone, new Intl.DateTimeFormat([], { dateStyle: 'full', timeStyle: 'long', timeZone: zone }));
    return formatters.get(zone).format(date);
}

export default class TimestampEntry extends Component {
    /** Puts out the slot that is lit up, if any. */
    static #putOut = () => {};

    /** @type {string} stable internal key (used by "relative to" links); the label is the template tag */
    SlotID = '';
    /** @type {string} the label as last announced, so a rename can tell the old tag from the new */
    #tag = '';
    /** @type {TimestampEntry | undefined} see ReferenceSlot */
    #reference = undefined;
    /** @type {string} the slot's time as last computed (ISO UTC, '' = none) */
    #resolved = '';

    /** The slot this one counts from; without one it is a fixed slot, with a date of its own. */
    get ReferenceSlot() { return this.#reference; }
    set ReferenceSlot(slot) {
        const dr = this.DataRef;
        this.#reference = slot;
        this.dataset.mode = this.Mode;
        dr.DateTimeInput.readOnly = Boolean(slot);
        dr.RelativeGroup.hidden = !slot;
        this.FillReferenceOptions();
    }

    get Mode() { return this.#reference ? 'relative' : 'fixed'; }

    /**
     * The fixed slot this one counts from in the end, through any others in between (itself when fixed).
     * @returns {TimestampEntry | undefined} undefined when they only count from each other
     */
    get Origin() {
        /** @type {TimestampEntry} */
        let slot = this;
        const seen = new Set();
        while (slot.ReferenceSlot) {
            if (seen.has(slot)) return undefined;
            seen.add(slot);
            slot = slot.ReferenceSlot;
        }
        return slot;
    }

    /** Makes a relative slot fixed, at the time it works out to now. */
    MakeFixed() {
        this.ReferenceSlot = undefined;
        this.Utc = this.#resolved;
    }

    get Label() { return this.DataRef.label.value; }
    set Label(val) {
        this.DataRef.label.value = val ?? '';
        this.#tag = this.Label.trim();
    }

    /** Puts the cursor in the label, ready to be typed over. */
    EditLabel() {
        this.DataRef.label.focus();
        this.DataRef.label.select();
    }

    /** @type {string} the fixed instant as an ISO UTC string ('' = not set); the date field only shows it, or `#resolved` in a relative slot */
    #utc = '';

    /** The instant of a fixed slot, as an ISO UTC string (empty when not set). */
    get Utc() { return this.#utc; }
    set Utc(val) {
        this.#utc = val || '';
        this.RefreshZone();
    }

    /** Redisplays the slot's time on the clock of the zone dates are typed in. */
    RefreshZone() {
        this.DataRef.DateTimeInput.value = utcToInput(this.#reference ? this.#resolved : this.#utc);
    }

    /** 60 minutes become 1 hour, 24 hours 1 day (and back down when stepping below 0); days stop at 999. */
    #carryOffset() {
        const [d, h, m] = this.#offsetParts();
        if ([d, h, m].every(n => Number.isNaN(n) || n >= 0) && !(h >= 24) && !(m >= 60) && !(d > 999)) return; // nothing to carry (also while a field is being retyped)
        this.#writeOffset(clamp(((d || 0) * 24 + (h || 0)) * 60 + (m || 0), 0, 999 * 1440 + 1439));
    }

    /** Splits a non-negative number of minutes into the days / hours / minutes fields (empty for 0). */
    #writeOffset(total) {
        const dr = this.DataRef;
        const [days, hours, minutes] = splitMinutes(total);
        dr.OffsetDays.value = String(days || '');
        dr.OffsetHours.value = String(hours || '');
        dr.OffsetMinutes.value = String(minutes || '');
    }

    /** The days / hours / minutes fields as numbers (NaN while one is empty or being retyped). */
    #offsetParts() {
        const { OffsetDays, OffsetHours, OffsetMinutes } = this.DataRef;
        return [OffsetDays, OffsetHours, OffsetMinutes].map(el => parseInt(el.value, 10));
    }

    get OffsetMinutes() {
        const sign = Number(this.DataRef.OffsetSignSelect.value) < 0 ? -1 : 1;
        const [days, hrs, mins] = this.#offsetParts().map(n => n || 0);
        return sign * ((days * 24 + hrs) * 60 + mins);
    }
    set OffsetMinutes(total) {
        const dr = this.DataRef;
        const num = Number(total) || 0;
        dr.OffsetSignSelect.value = num < 0 ? '-1' : '+1';
        this.#writeOffset(Math.abs(num));
    }

    /**
     * Moves the slot, from the timeline.
     * @param {number} minutes a relative slot's new offset; a fixed one's new time, since 1970
     */
    MoveTo(minutes) {
        if (this.#reference) this.OffsetMinutes = minutes;
        else this.Utc = new Date(minutes * 60 * 1000).toISOString();
    }

    /** Scrolls to the slot and lights it up. */
    Reveal() {
        this.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        this.LightUp();
    }

    /** Lights the slot up until the next click or key press, or until another one is lit. */
    LightUp() {
        TimestampEntry.#putOut();
        const lit = new AbortController();
        TimestampEntry.#putOut = () => { this.classList.remove('is-lit'); lit.abort(); };
        this.classList.add('is-lit');
        for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, () => TimestampEntry.#putOut(), { capture: true, signal: lit.signal });
    }

    get Style() { return this.DataRef.style.value; }
    set Style(val) {
        this.DataRef.style.value = val ?? '';
    }

    /**
     * The slot's resolved time (an ISO UTC string): a relative slot shows it in the date field, and a fixed one
     * shows it under that field when dates are typed in a zone other than the browser's own.
     * A time already behind us is tinted, and says so in its tooltip.
     */
    set ComputedTime(val) {
        this.#resolved = val;
        const relative = Boolean(this.#reference);
        if (relative) this.RefreshZone();

        const date = new Date(val);
        const valid = !isNaN(date);
        const past = date < Date.now(); // never for an invalid date
        const { DateTimeInput, LocalHint, LocalTime } = this.DataRef;
        this.classList.toggle('is-past', past);
        const about = relative && valid ? `Resolves to ${formatWhen(date)}` : 'Date & time (in the time zone chosen in the top bar)';
        DateTimeInput.title = `${past ? 'Already in the past. ' : ''}${about}`;

        LocalHint.hidden = relative || !valid || isLocalZone();
        LocalTime.value = utcToInput(val, LOCAL_ZONE);
    }

    /** Whether its time is already behind us (as of the last ComputedTime). */
    get Past() { return this.classList.contains('is-past'); }

    /** Flags a label shared with another slot: only the first one would resolve in the template. */
    set Duplicate(isDuplicate) {
        const input = this.DataRef.label;
        input.classList.toggle('is-duplicate', isDuplicate);
        input.title = isDuplicate
            ? 'Another timestamp has this label; only the first one is used by {tags}'
            : 'Label (also the {tag} name used in the template)';
    }

    ComponentReady() {
        const dr = this.DataRef;

        dr.InsertTag.addEventListener('click', () => this.Emit('insert-tag', { tag: this.#tag }));
        // The list itself belongs to <timestamp-manager>, which answers these.
        dr.DuplicateSlot.addEventListener('click', () => this.Emit('slot-duplicate'));
        dr.RemoveSlot.addEventListener('click', () => this.Emit('slot-remove'));

        // The label is the tag used in the template; renaming it rewrites the template's tags.
        // An empty label keeps the previous tag until a new one is typed.
        dr.label.addEventListener('input', () => {
            const next = this.Label.trim();
            if (next && next !== this.#tag) {
                this.Emit('slot-label-change', { oldLabel: this.#tag, newLabel: next });
                this.#tag = next;
            }
            this.#edited();
        });

        dr.DateTimeInput.addEventListener('input', () => {
            this.#utc = inputToUtc(dr.DateTimeInput.value);
            this.#edited();
        });
        dr.style.addEventListener('change', () => this.#edited());
        dr.OffsetSignSelect.addEventListener('change', () => this.#edited());
        // The fields run one step past their range (hours -1 to 24, minutes -5 to 60) so stepping can carry over.
        for (const input of [dr.OffsetDays, dr.OffsetHours, dr.OffsetMinutes]) {
            input.addEventListener('input', () => {
                this.#carryOffset();
                this.#edited();
            });
        }

        // A common offset: the length only, before or after stays as it is.
        dr.QuickBtn.popoverTargetElement = dr.QuickMenu;
        dr.QuickMenu.addEventListener('click', (e) => {
            const button = e.target.closest('button');
            if (!button) return;
            this.#writeOffset(Number(button.dataset.minutes));
            dr.QuickMenu.hidePopover();
            this.#edited();
        });

        dr.Reference.addEventListener('focus', () => this.FillReferenceOptions());
        dr.Reference.addEventListener('change', () => {
            const slot = this.#others.find(other => other.SlotID === dr.Reference.value);
            if (slot) this.ReferenceSlot = slot;
            else this.MakeFixed();
            this.#edited();
        });
    }

    /** @returns {TimestampEntry[]} every other slot in the list */
    get #others() {
        return /** @type {TimestampEntry[]} */ ([...(this.parentElement?.children ?? [])].filter(slot => slot !== this));
    }

    /** Offers a fixed date, or any other slot in the list to count from. */
    FillReferenceOptions() {
        const { Reference } = this.DataRef;
        const others = this.#others;
        const group = document.createElement('optgroup');
        group.label = 'Relative to';
        group.append(...others.map(slot => new Option(slot.Label || slot.SlotID, slot.SlotID)));
        Reference.replaceChildren(new Option('Fixed date', ''), ...(others.length ? [group] : []));
        Reference.value = this.#reference?.SlotID ?? '';
    }

    toSlotData() {
        return {
            id: this.SlotID,
            label: this.Label,
            mode: this.Mode,
            style: this.Style,
            utc: this.Utc,
            refId: this.#reference?.SlotID ?? '',
            offsetMinutes: this.OffsetMinutes,
        };
    }

    #edited() {
        this.Emit('slot-edit');
    }
}
