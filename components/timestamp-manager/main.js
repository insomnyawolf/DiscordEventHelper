import Component from "../component.js";
import Slot from "../timestamp-manager-item/main.js";
import { recomputeRelativeTimestamps } from "../../js/timestamps.js";
import { nowUtc, utcToInput, inputToUtc } from "../../js/timezone.js";
import { uniqueName } from "../../js/util.js";
import { DEFAULT_FORMAT } from "../../js/defaults.js";
import { cloneSlots } from "../../js/presets.js";

export default class TimestampManager extends Component {
    /** @returns {Slot[]} the slots, in list order (the list itself is the only record of them) */
    get Slots() {
        return /** @type {Slot[]} */ ([...this.DataRef.TimestampList.children]);
    }

    ComponentReady() {
        const dr = this.DataRef;

        dr.addTimestampBtn.addEventListener('click', () => this.AddSlot());
        // What the slots ask of the list they are in.
        const list = dr.TimestampList;
        list.addEventListener('slot-edit', () => this.RecomputeAll());
        list.addEventListener('slot-move', (e) => this.MoveSlot(e.target, e.detail.delta));
        list.addEventListener('slot-duplicate', (e) => this.DuplicateSlot(e.target));
        list.addEventListener('slot-remove', (e) => this.RemoveSlot(e.target));
        dr.styleSelect.addEventListener('change', () => this.Emit('slots-change'));
        dr.shiftSelect.addEventListener('change', () => {
            const [, amount, unit] = /^(-?\d+)([dm])$/.exec(dr.shiftSelect.value) ?? [];
            if (amount) this.ShiftAll(Number(amount), unit === 'm' ? 'months' : 'days');
            dr.shiftSelect.value = '';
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
        this.setSlots(cloneSlots(slots));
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

    /**
     * Moves every fixed slot by whole days or months; relative slots follow. The clock time stays the same in the
     * zone dates are typed in, so a daylight saving change in between doesn't move an event by an hour.
     * A month from the 31st lands on the month's last day (Jan 31 + 1 month = Feb 28/29).
     * @param {number} amount
     * @param {'days' | 'months'} [unit]
     */
    ShiftAll(amount, unit = 'days') {
        if (!amount) return;
        for (const slot of this.Slots) {
            if (slot.Mode !== 'fixed' || !slot.Utc) continue;
            const [date, time] = utcToInput(slot.Utc).split('T');
            const day = new Date(date + 'T00:00Z');
            if (unit === 'months') {
                const dayOfMonth = day.getUTCDate();
                day.setUTCDate(1);
                day.setUTCMonth(day.getUTCMonth() + amount);
                const lastDay = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0)).getUTCDate();
                day.setUTCDate(Math.min(dayOfMonth, lastDay));
            } else {
                day.setUTCDate(day.getUTCDate() + amount);
            }
            slot.Utc = inputToUtc(`${day.toISOString().slice(0, 10)}T${time}`);
        }
        this.RecomputeAll();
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
        if (delta < 0) slot.previousElementSibling?.before(slot);
        else slot.nextElementSibling?.after(slot);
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

    // Each slot shows its resolved time, and whether another slot has the same label.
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
    }
}
