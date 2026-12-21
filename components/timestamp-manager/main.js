import Component from "../component.js";
import Slot from "../timestamp-manager-item/main.js";
import { recomputeRelativeTimestamps } from "../../js/timestamps.js";
import { nowUtc, utcToInput, inputToUtc } from "../../js/timezone.js";
import { uniqueName, moveSibling } from "../../js/util.js";
import { DEFAULT_FORMAT } from "../../js/defaults.js";

// Calendar dates as "YYYY-MM-DD" strings, worked out in UTC so no time zone or daylight saving gets in the way.
// hours * minutes * seconds * milliseconds
const DAY_MS = 24 * 60 * 60 * 1000; 

/**
 * @param {string} date "YYYY-MM-DD"
 * @param {number} days may be negative
 * @returns {string} "YYYY-MM-DD"
 */
function addDays(date, days) {
    return new Date(Date.parse(`${date}T00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The same day of the month, `months` later; a day the target month lacks becomes its last day (Jan 31 + 1 = Feb 28/29).
 * @param {string} date "YYYY-MM-DD"
 * @param {number} months may be negative
 * @returns {string} "YYYY-MM-DD"
 */
function addMonths(date, months) {
    const [year, month, day] = date.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

/**
 * @param {string} from "YYYY-MM-DD"
 * @param {string} to "YYYY-MM-DD"
 * @returns {number} whole days from `from` to `to`
 */
function daysBetween(from, to) {
    return Math.round((Date.parse(`${to}T00:00Z`) - Date.parse(`${from}T00:00Z`)) / DAY_MS);
}

export default class TimestampManager extends Component {
    /** @returns {Slot[]} the slots, in list order (the list itself is the only record of them) */
    get Slots() {
        return /** @type {Slot[]} */ ([...this.DataRef.TimestampList.children]);
    }

    ComponentReady() {
        // Times pass while the page is open: check once a minute which are behind us.
        setInterval(() => this.#refresh(), 60 * 1000);
        const dr = this.DataRef;

        dr.addTimestampBtn.addEventListener('click', () => this.AddSlot());
        // What the slots ask of the list they are in.
        const list = dr.TimestampList;
        list.addEventListener('slot-edit', () => this.RecomputeAll());
        list.addEventListener('slot-move', (e) => this.MoveSlot(e.target, e.detail.delta));
        list.addEventListener('slot-duplicate', (e) => this.DuplicateSlot(e.target));
        list.addEventListener('slot-remove', (e) => this.RemoveSlot(e.target));
        dr.styleSelect.addEventListener('change', () => this.Emit('slots-change'));
        // Options are "today" or "<unit>:<amount>", e.g. "days:7" or "months:-1".
        dr.shiftSelect.addEventListener('change', () => {
            const choice = dr.shiftSelect.value;
            dr.shiftSelect.value = '';
            if (choice === 'today') this.ShiftToToday();
            else if (choice) {
                const [unit, amount] = choice.split(':');
                this.ShiftAll(Number(amount), /** @type {'days' | 'months'} */ (unit));
            }
        });

        // Using the select shouldn't open/close the section
        dr.DefaultStylePicker.addEventListener('click', e => e.preventDefault());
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

    #nextSlotId(slots) {
        const used = new Set(slots.map(s => s.SlotID));
        let n = slots.length + 1;
        while (used.has('t' + n)) {
            n += 1;
        }
        return 't' + n;
    }

    AddSlot() {
        this.#createSlot().FillReferenceOptions();
        this.RecomputeAll();
    }

    /** Builds a slot at the end of the list (defaults for anything `initialData` lacks); no recompute, no event. */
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

        const mode = initialData?.mode || (lastSlot ? 'relative' : 'fixed');
        item.Mode = mode;

        if (initialData?.refId) {
            item.ReferenceSlot = slots.find(s => s.SlotID === initialData.refId);
        } else if (mode === 'relative' && lastSlot) {
            item.ReferenceSlot = lastSlot;
        }
        return item;
    }

    /** Copies a slot right below itself, with a label that doesn't clash, and lands on its label for renaming. */
    DuplicateSlot(source) {
        const taken = new Set(this.Slots.map(s => s.Label.trim()));
        const base = source.Label.trim().replace(/\s*\(\d+\)$/, '') || 'Slot';
        const copy = this.#createSlot({ ...source.toSlotData(), id: undefined, label: uniqueName(base, name => taken.has(name)) });
        source.after(copy);
        copy.FillReferenceOptions();
        this.RecomputeAll();

        copy.scrollIntoView({ block: 'nearest' });
        copy.DataRef.label.focus();
        copy.DataRef.label.select();
    }

    /** Slots with a date of their own (fixed and set); relative ones follow them. */
    get #datedSlots() {
        return this.Slots.filter(slot => slot.Mode === 'fixed' && slot.Utc);
    }

    /**
     * Gives every dated slot a new calendar date, keeping its clock time in the zone dates are typed in
     * (so a daylight saving change in between doesn't move an event by an hour).
     * @param {(date: string) => string} newDate "YYYY-MM-DD" to "YYYY-MM-DD"
     */
    #moveDates(newDate) {
        for (const slot of this.#datedSlots) {
            const [date, time] = utcToInput(slot.Utc).split('T');
            slot.Utc = inputToUtc(`${newDate(date)}T${time}`);
        }
        this.RecomputeAll();
    }

    /**
     * Moves every dated slot by whole days or months.
     * @param {number} amount may be negative
     * @param {'days' | 'months'} unit
     */
    ShiftAll(amount, unit) {
        this.#moveDates(date => unit === 'months' ? addMonths(date, amount) : addDays(date, amount));
    }

    /** Moves every dated slot by the same number of days so the earliest lands on today; the gaps between them stay. */
    ShiftToToday() {
        const dates = this.#datedSlots.map(slot => utcToInput(slot.Utc).slice(0, 10)).sort();
        if (!dates.length) return;
        const days = daysBetween(dates[0], utcToInput(nowUtc()).slice(0, 10));
        if (days) this.ShiftAll(days, 'days');
    }

    /** @param {Slot} Slot */
    RemoveSlot(Slot) {
        Slot.remove();
        // Only slots that pointed at it need fixing; the others refill their "relative to" list when it next gets focus.
        for (const s of this.Slots) {
            if (s.ReferenceSlot !== Slot) continue;
            s.Mode = 'fixed';
            s.ReferenceSlot = undefined;
            s.FillReferenceOptions();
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
            const item = slots[i];
            if (data.refId) item.ReferenceSlot = slots.find(s => s.SlotID === data.refId);
            item.FillReferenceOptions();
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

    // Each slot shows its resolved time and whether another slot has the same label; the panel lists times already past.
    #refresh() {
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
        const now = Date.now();
        const past = slots.filter(s => s.utc && Date.parse(s.utc) < now).map(s => s.label);
        this.DataRef.pastNote.textContent = past.length ? `Already in the past: ${past.join(', ')}.` : '';
        this.DataRef.pastNote.hidden = !past.length;
    }
}
