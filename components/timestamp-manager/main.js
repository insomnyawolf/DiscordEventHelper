import Component from "../component.js";
import Slot from "../timestamp-manager-item/main.js";
import { recomputeRelativeTimestamps, nextSlotId } from "../../js/timestamps.js";
import { nowUtc, utcToInput, inputToUtc } from "../../js/timezone.js";
import { uniqueName, moveSibling } from "../../js/util.js";
import { DEFAULT_FORMAT } from "../../js/defaults.js";

// hours * minutes * seconds * milliseconds
const DAY_MS = 24 * 60 * 60 * 1000;

// Calendar dates are "YYYY-MM-DD" strings, worked out in UTC so no time zone or daylight saving gets in the way.

/**
 * @param {string} date "YYYY-MM-DD"
 * @param {number} days may be negative
 * @returns {string} "YYYY-MM-DD"
 */
function addDays(date, days) {
    return new Date(Date.parse(`${date}T00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * @param {string} from "YYYY-MM-DD"
 * @param {string} to "YYYY-MM-DD"
 * @returns {number} whole days from `from` to `to`
 */
function daysBetween(from, to) {
    return Math.round((Date.parse(`${to}T00:00Z`) - Date.parse(`${from}T00:00Z`)) / DAY_MS);
}

/**
 * The calendar date of an instant, in the zone dates are typed in.
 * @param {string} utc ISO UTC string
 * @returns {string} "YYYY-MM-DD"
 */
function dateOf(utc) {
    return utcToInput(utc).slice(0, 10);
}

export default class TimestampManager extends Component {
    /** @returns {Slot[]} the slots, in list order (the list itself is the only record of them) */
    get Slots() {
        return /** @type {Slot[]} */ ([...this.DataRef.TimestampList.children]);
    }

    ComponentReady() {
        document.addEventListener('timezone-change', () => this.RefreshZone());
        // Times pass while the page is open: check once a minute which are behind us.
        setInterval(() => this.#refresh(), 60 * 1000);
        const dr = this.DataRef;

        dr.addTimestampBtn.addEventListener('click', () => this.AddSlot());
        // What the slots ask of the list they are in.
        const list = dr.TimestampList;
        list.addEventListener('slot-edit', () => this.RecomputeAll());
        // Slots that count from it show its new name; the others refill their list when it next gets focus.
        list.addEventListener('slot-label-change', (e) => {
            for (const s of this.Slots) if (s.ReferenceSlot === e.target) s.FillReferenceOptions();
        });
        list.addEventListener('slot-move', (e) => this.MoveSlot(e.target, e.detail.delta));
        list.addEventListener('slot-duplicate', (e) => this.DuplicateSlot(e.target));
        list.addEventListener('slot-remove', (e) => this.RemoveSlot(e.target));
        dr.timeline.addEventListener('timeline-move', (e) => {
            this.#slotById(e.detail.id).MoveTo(e.detail.minutes);
            this.RecomputeAll();
        });
        dr.timeline.addEventListener('timeline-pick', (e) => this.#slotById(e.detail.id).Reveal());
        dr.styleSelect.addEventListener('change', () => this.Emit('slots-change'));
        dr.moveBtn.popoverTargetElement = dr.moveMenu;
        // A date still being typed is not valid yet (the year goes 0002, 0020...): it moves nothing.
        dr.firstDate.addEventListener('change', () => {
            if (dr.firstDate.value && dr.firstDate.validity.valid) this.MoveFirstTo(dr.firstDate.value);
        });
        dr.todayBtn.addEventListener('click', () => this.MoveFirstTo(dateOf(nowUtc())));
        dr.moveDays.addEventListener('click', (e) => {
            const button = e.target.closest('button');
            if (button) this.MoveAll(Number(button.dataset.days));
        });

        // Clicks around the controls shouldn't open/close the section (on the buttons themselves they don't).
        dr.DefaultStylePicker.addEventListener('click', (e) => { if (!e.target.closest('button')) e.preventDefault(); });
    }

    get globalFormat() {
        return this.DataRef.styleSelect.value;
    }

    set globalFormat(val) {
        this.DataRef.styleSelect.value = val || DEFAULT_FORMAT;
    }

    /** This panel's part of the editor state. */
    get state() {
        return { globalFormat: this.globalFormat, slots: this.getSlots() };
    }

    /** Loads a preset's default style and (a copy of) its slots. */
    applyData({ globalFormat, slots }) {
        this.globalFormat = globalFormat;
        this.setSlots(slots);
    }

    /** @returns {Slot} */
    #slotById(id) {
        return this.Slots.find(slot => slot.SlotID === id);
    }

    #nextSlotId(slots) {
        return nextSlotId(new Set(slots.map(s => s.SlotID)), slots.length + 1);
    }

    AddSlot() {
        const last = this.Slots.at(-1);
        this.#createSlot().ReferenceSlot = last;
        this.RecomputeAll();
    }

    /**
     * Builds a slot at the end of the list (defaults for anything `initialData` lacks); no recompute, no event.
     * The caller sets its `ReferenceSlot` (undefined for a fixed slot) once it is in place.
     */
    #createSlot(initialData = null) {
        const slots = this.Slots;
        const newId = initialData?.id || this.#nextSlotId(slots);
        const lastSlot = slots.at(-1);

        /** @type {Slot} */
        const item = document.createElement('timestamp-manager-item');
        item.SlotID = newId;
        this.DataRef.TimestampList.appendChild(item);

        item.Label = initialData?.label || ('Slot ' + newId.toUpperCase());
        item.Style = initialData?.style || '';
        item.Utc = initialData?.utc || (lastSlot ? '' : nowUtc());
        item.OffsetMinutes = initialData?.offsetMinutes ?? (lastSlot ? 60 : 0);
        return item;
    }

    /** Copies a slot right below itself, with a label that doesn't clash, and lands on its label for renaming. */
    DuplicateSlot(source) {
        const taken = new Set(this.Slots.map(s => s.Label.trim()));
        const base = source.Label.trim().replace(/\s*\(\d+\)$/, '') || 'Slot';
        const copy = this.#createSlot({ ...source.toSlotData(), id: undefined, label: uniqueName(base, name => taken.has(name)) });
        source.after(copy);
        copy.ReferenceSlot = source.ReferenceSlot;
        this.RecomputeAll();

        copy.scrollIntoView({ block: 'nearest' });
        copy.EditLabel();
    }

    /** Slots with a date of their own (fixed and set); relative ones follow them. */
    get #datedSlots() {
        return this.Slots.filter(slot => slot.Mode === 'fixed' && slot.Utc);
    }

    /**
     * Moves every dated slot by whole days, keeping its clock time in the zone dates are typed in
     * (so a daylight saving change in between doesn't move an event by an hour).
     * @param {number} days may be negative
     */
    MoveAll(days) {
        for (const slot of this.#datedSlots) {
            const [date, time] = utcToInput(slot.Utc).split('T');
            slot.Utc = inputToUtc(`${addDays(date, days)}T${time}`);
        }
        this.RecomputeAll();
    }

    /** The date of the earliest dated slot, "YYYY-MM-DD" (empty when there is none). */
    get #firstDate() {
        return this.#datedSlots.map(slot => dateOf(slot.Utc)).sort()[0] ?? '';
    }

    /**
     * Moves every dated slot by the same number of days so the earliest lands on `date`; the gaps between them stay.
     * @param {string} date "YYYY-MM-DD"
     */
    MoveFirstTo(date) {
        const days = daysBetween(this.#firstDate, date);
        if (days) this.MoveAll(days);
    }

    /** @param {Slot} Slot */
    RemoveSlot(Slot) {
        Slot.remove();
        // Slots that counted from it keep their time, as fixed ones; the others refill their list when it next gets focus.
        for (const s of this.Slots) {
            if (s.ReferenceSlot === Slot) s.MakeFixed();
        }
        this.RecomputeAll();
    }

    /**
     * @param {Slot} slot
     * @param {number} delta
     */
    MoveSlot(slot, delta) {
        moveSibling(slot, delta);
        this.RecomputeAll();
    }

    /** Replaces all slots. Loading is silent: no `slots-change` fires, so the caller syncs afterwards. */
    setSlots(slotsData) {
        this.DataRef.TimestampList.replaceChildren();
        for (const data of slotsData) {
            this.#createSlot(data);
        }
        // Second pass, now that every slot exists: a slot can be relative to one further down the list.
        const slots = this.Slots;
        slotsData.forEach((data, i) => {
            slots[i].ReferenceSlot = slots.find(s => s.SlotID === data.refId);
        });
        this.#refresh();
    }

    /** The slots' data, relative times resolved (a fresh copy on every call). */
    getSlots() {
        const slots = this.Slots.map(s => s.toSlotData());
        recomputeRelativeTimestamps(slots);
        return slots;
    }

    /** The zone dates are typed in changed: every date field redisplays its (unchanged) instant. Nothing is saved. */
    RefreshZone() {
        this.Slots.forEach(s => s.RefreshZone());
        this.#refresh();
    }

    /** After any slot change: refresh what the slots show, then announce it. */
    RecomputeAll() {
        this.#refresh();
        this.Emit('slots-change');
    }

    // Each slot shows its resolved time and whether another slot has the same label; the panel counts the times
    // already past, "Move all" shows the earliest date, and the timeline draws them.
    #refresh() {
        this.DataRef.firstDate.value = this.#firstDate;
        const items = this.Slots;
        const slots = this.getSlots();
        const labelCounts = new Map();
        for (const s of slots) {
            const key = s.label.trim();
            if (key) labelCounts.set(key, (labelCounts.get(key) || 0) + 1);
        }
        slots.forEach((s, i) => {
            items[i].ComputedTime = s.utc || '';
            items[i].Duplicate = labelCounts.get(s.label.trim()) > 1;
        });
        this.DataRef.timeline.Slots = slots;
        const past = items.filter(item => item.Past).length;
        this.DataRef.pastNote.textContent = past ? `${past} in the past` : '';
        this.DataRef.pastNote.hidden = !past;
    }
}
