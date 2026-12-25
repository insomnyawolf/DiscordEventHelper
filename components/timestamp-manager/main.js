import Component from "../component.js";
import { recomputeRelativeTimestamps, nextSlotId } from "../../js/timestamps.js";
import { nowUtc, utcToInput, inputToUtc } from "../../js/timezone.js";
import { uniqueName } from "../../js/util.js";
import { areSlotsGrouped } from "../../js/layout.js";
import { showToast } from "../../js/ui.js";

/** @typedef {import("../timestamp-manager-item/main.js").default} Slot */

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
    /** @type {Slot | undefined} the last slot edited since they were sorted, to show where it goes when the slots are sorted */
    #edited = undefined;

    /** @type {(() => void)[]} take away the toasts that offer to undo a removal */
    #undoToasts = [];

    /** @returns {Slot[]} the slots, in list order: earliest first, once they are sorted (the list itself is the only record of them) */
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
        list.addEventListener('slot-edit', (e) => {
            this.#edited = e.target;
            this.RecomputeAll();
        });
        // Slots that count from it show its new name; the others refill their list when it next gets focus.
        list.addEventListener('slot-label-change', (e) => {
            for (const s of this.Slots) if (s.ReferenceSlot === e.target) s.FillReferenceOptions();
        });
        list.addEventListener('slot-duplicate', (e) => this.DuplicateSlot(e.target));
        list.addEventListener('slot-remove', (e) => this.RemoveSlot(e.target));
        // Nothing changes place while slots are being edited: they are sorted once something outside the list is
        // clicked or focused. Before that click is handled, so "Add slot" counts from the latest one.
        const sortOutside = (e) => { if (!list.contains(e.target)) this.#sortInSight(); };
        document.addEventListener('click', sortOutside, { capture: true });
        document.addEventListener('focusin', sortOutside);
        document.addEventListener('slot-groups-change', () => this.#sortInSight());
        dr.timeline.addEventListener('timeline-move', (e) => {
            this.#edited = this.#slotById(e.detail.id);
            this.#edited.MoveTo(e.detail.minutes);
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

    /** This panel's part of the editor state. */
    get state() {
        return { globalFormat: this.DataRef.styleSelect.value, slots: this.getSlots() };
    }

    /** Loads a preset's default style and (a copy of) its slots. It is silent: no `slots-change` fires, so the caller syncs afterwards. */
    applyData({ globalFormat, slots: slotsData }) {
        for (const dismiss of this.#undoToasts.splice(0)) dismiss(); // those slots were of what is being replaced
        this.DataRef.styleSelect.value = globalFormat;
        this.DataRef.TimestampList.replaceChildren();
        for (const data of slotsData) this.#createSlot(data);
        // Second pass, now that every slot exists: a slot can be relative to one further down the list.
        const slots = this.Slots;
        slotsData.forEach((data, i) => {
            slots[i].ReferenceSlot = slots.find(s => s.SlotID === data.refId);
        });
        this.#sort();
        this.#refresh();
    }

    /** @returns {Slot} */
    #slotById(id) {
        return this.Slots.find(slot => slot.SlotID === id);
    }

    #nextSlotId(slots) {
        return nextSlotId(new Set(slots.map(s => s.SlotID)), slots.length + 1);
    }

    /** Adds a slot that counts from the last one, and lands on its label for naming it. */
    AddSlot() {
        const last = this.Slots.at(-1);
        const slot = this.#createSlot();
        slot.ReferenceSlot = last;
        this.#landOn(slot);
    }

    /** Puts a new slot in its place, in view and with the cursor in its label. */
    #landOn(slot) {
        this.#sort();
        this.RecomputeAll();
        slot.scrollIntoView({ block: 'nearest' });
        slot.EditLabel();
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

    /** Copies a slot (right below itself, as both have the same time), with a label that doesn't clash, and lands on its label for renaming. */
    DuplicateSlot(source) {
        const taken = new Set(this.Slots.map(s => s.Label.trim()));
        const base = source.Label.trim().replace(/\s*\(\d+\)$/, '') || 'Slot';
        const copy = this.#createSlot({ ...source.toSlotData(), id: undefined, label: uniqueName(base, name => taken.has(name)) });
        source.after(copy);
        copy.ReferenceSlot = source.ReferenceSlot;
        this.#landOn(copy);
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

    /**
     * Removes a slot, and offers to undo it for a while.
     * @param {Slot} slot
     */
    RemoveSlot(slot) {
        slot.remove();
        // Slots that counted from it keep their time, as fixed ones; the others refill their list when it next gets focus.
        const followers = this.Slots.filter(s => s.ReferenceSlot === slot);
        for (const s of followers) s.MakeFixed();
        const times = followers.map(s => s.Utc);
        this.#sort(); // those may be groups of their own now
        this.RecomputeAll();

        const undo = () => this.#restoreSlot(slot, followers.filter((s, i) => s.Mode === 'fixed' && s.Utc === times[i]));
        this.#undoToasts.push(showToast(`Removed "${slot.Label}"`, false, { label: 'Undo', onClick: undo }));
    }

    /**
     * Brings a removed slot back.
     * @param {Slot} slot
     * @param {Slot[]} followers the slots that count from it again: the ones left as its removal made them
     */
    #restoreSlot(slot, followers) {
        if (this.#slotById(slot.SlotID)) slot.SlotID = this.#nextSlotId(this.Slots); // a newer slot took its id
        this.DataRef.TimestampList.append(slot);
        if (slot.ReferenceSlot && !slot.ReferenceSlot.isConnected) slot.MakeFixed(); // the one it counted from is gone too
        for (const s of followers) s.ReferenceSlot = slot;
        this.#sort();
        this.RecomputeAll();
        slot.Reveal();
    }

    /**
     * Puts the slots in order of time. The ones at the same time stay as they were, and the ones without a time go last.
     * Grouped, that is the order inside each group, and the groups go by their earliest slot.
     * @returns {boolean} whether any changed place
     */
    #sort() {
        const slots = this.Slots;
        const times = new Map(this.getSlots().map((data, i) => [slots[i], Date.parse(data.utc) || Infinity]));
        let sorted = slots.toSorted((a, b) => times.get(a) - times.get(b) || 0); // Infinity - Infinity is NaN
        for (const slot of slots) delete slot.dataset.group;
        if (areSlotsGrouped()) {
            const groups = Map.groupBy(sorted, slot => slot.Origin);
            sorted = [...groups.values()].flat();
            // One group alone has nothing to be told apart from.
            if (groups.size > 1) for (const [origin, [first]] of groups) first.dataset.group = origin ? origin.Label || origin.SlotID : 'No fixed date';
        }
        // Only the ones out of place are moved: emptying the list would lose how far it is scrolled.
        const list = this.DataRef.TimestampList;
        let moved = false;
        sorted.forEach((slot, i) => {
            if (list.children[i] === slot) return;
            list.insertBefore(slot, list.children[i]);
            moved = true;
        });
        return moved;
    }

    /** Sorts the slots by sliding them to their new places, and lights up the one just edited if it got another. */
    #sortInSight() {
        const edited = this.#edited;
        this.#edited = undefined;
        const before = this.Slots;
        const tops = before.map(slot => slot.getBoundingClientRect().top);
        if (!this.#sort()) return;
        this.RecomputeAll();

        if (edited && before.indexOf(edited) !== this.Slots.indexOf(edited)) edited.LightUp();
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        before.forEach((slot, i) => {
            const distance = tops[i] - slot.getBoundingClientRect().top;
            const zIndex = slot === edited ? 1 : 0; // the edited one goes over the rest
            if (distance) slot.animate([{ transform: `translateY(${distance}px)`, zIndex }, { transform: 'none', zIndex }], { duration: 300, easing: 'ease-out' });
        });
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
