import Component from "../component.js";
import Slot from "../timestamp-manager-item/main.js";
import { recomputeRelativeTimestamps, toLocalDatetimeInputValue } from "../../js/timestamps.js";
import { uniqueName } from "../../js/presets.js";
import { DEFAULT_FORMAT } from "../../js/defaults.js";

export default class TimestampManager extends Component {
    /** @type {HTMLElement} */
    Children = undefined;

    /** @type {Slot[]} */
    Slots = [];

    #slots = null; // cached result of the last RecomputeAll
    #quiet = false; // set while a whole slot list is being loaded: no change events until it is done

    ComponentReady() {
        this.Children = this.DataRef.TimestampList;
        this.styleSelect = this.DataRef.styleSelect;

        this.DataRef.addTimestampBtn.addEventListener('click', () => this.AddSlot());
        this.styleSelect?.addEventListener('change', () => this.#emitChange());

        // Using the select shouldn't open/close the section
        this.DataRef.DefaultStylePicker.addEventListener('click', e => e.preventDefault());
    }

    get globalFormat() {
        return this.styleSelect ? this.styleSelect.value : DEFAULT_FORMAT;
    }

    set globalFormat(val) {
        if (this.styleSelect && val) {
            this.styleSelect.value = val;
        }
    }

    GetNextSlotId(slots) {
        const used = new Set(slots.map(s => s.SlotID));
        let n = slots.length + 1;
        while (used.has('t' + n)) {
            n += 1;
        }
        return 't' + n;
    }

    AddSlot(initialData = null) {
        const newId = initialData?.id || this.GetNextSlotId(this.Slots);
        const lastSlot = this.Slots[this.Slots.length - 1];

        /** @type {Slot} */
        const item = document.createElement('timestamp-manager-item');
        item.SlotID = newId;
        item.Manager = this;

        this.Children.appendChild(item);
        this.Slots.push(item);

        item.Label = initialData?.label || ('Slot ' + newId.toUpperCase());
        item.Style = initialData?.style || '';
        item.DatetimeLocal = initialData?.datetimeLocal || (lastSlot ? '' : toLocalDatetimeInputValue(new Date()));
        item.OffsetMinutes = initialData?.offsetMinutes ?? (lastSlot ? 60 : 0);

        const mode = initialData?.mode || (lastSlot ? 'relative' : 'fixed');
        item.Mode = mode;

        if (initialData?.refId) {
            item.ReferenceSlot = this.Slots.find(s => s.SlotID === initialData.refId);
        } else if (mode === 'relative' && lastSlot) {
            item.ReferenceSlot = lastSlot;
        }

        item.FillReferenceOptions();
        this.RecomputeAll();
        return item;
    }

    /** Copies a slot right below itself, with a label that doesn't clash, and lands on its label for renaming. */
    DuplicateSlot(source) {
        const taken = new Set(this.Slots.map(s => s.Label.trim()));
        const base = source.Label.trim().replace(/\s*\(\d+\)$/, '') || 'Slot';
        const copy = this.AddSlot({ ...source.toSlotData(), id: undefined, label: uniqueName(base, name => taken.has(name)) });
        this.Slots.splice(this.Slots.indexOf(copy), 1);
        this.Slots.splice(this.Slots.indexOf(source) + 1, 0, copy);
        this.Children.replaceChildren(...this.Slots);
        this.RecomputeAll();

        copy.scrollIntoView({ block: 'nearest' });
        copy.DataRef.label.focus();
        copy.DataRef.label.select();
    }

    /** @param {Slot} Slot */
    RemoveSlot(Slot) {
        this.Slots = this.Slots.filter(i => i !== Slot);

        for (const s of this.Slots) {
            if (s.ReferenceSlot === Slot) {
                s.Mode = 'fixed';
                s.ReferenceSlot = undefined;
            }
            s.FillReferenceOptions();
        }
        this.RecomputeAll();
    }

    /**
     * @param {Slot} slot
     * @param {number} delta
     */
    MoveSlot(slot, delta) {
        const idx = this.Slots.indexOf(slot);
        const targetIdx = idx + delta;
        if (idx === -1 || targetIdx < 0 || targetIdx >= this.Slots.length) return;

        [this.Slots[idx], this.Slots[targetIdx]] = [this.Slots[targetIdx], this.Slots[idx]];
        this.Children.replaceChildren(...this.Slots);
        this.RecomputeAll();
    }

    /** Replaces all slots. Loading is silent: no `slots-change` fires, so the caller syncs afterwards. */
    setSlots(slotsData) {
        this.#quiet = true;
        try {
            this.Children.innerHTML = '';
            this.Slots = [];
            this.#slots = null;
            for (const data of (slotsData || [])) {
                this.AddSlot(data);
            }
            // Second pass to resolve forward references
            for (const item of this.Slots) {
                item.FillReferenceOptions();
            }
            this.RecomputeAll();
        } finally {
            this.#quiet = false;
        }
    }

    /** Fresh copies of the slot data; the computed list is cached until the next RecomputeAll. */
    getSlots() {
        if (!this.#slots) this.#compute();
        return this.#slots.map(s => ({ ...s }));
    }

    #compute() {
        const raw = this.Slots.map(s => s.toSlotData());
        recomputeRelativeTimestamps(raw);
        this.#slots = raw;
        return raw;
    }

    RecomputeAll() {
        const raw = this.#compute();
        const labelCounts = new Map();
        for (const s of raw) {
            const key = s.label.trim();
            if (key) labelCounts.set(key, (labelCounts.get(key) || 0) + 1);
        }
        for (let i = 0; i < this.Slots.length; i++) {
            this.Slots[i].ComputedTime = raw[i].datetimeLocal || '';
            this.Slots[i].Duplicate = labelCounts.get(raw[i].label.trim()) > 1;
        }
        this.#emitChange();
    }

    #emitChange() {
        if (this.#quiet) return;
        this.Emit('slots-change', { slots: this.getSlots(), globalFormat: this.globalFormat });
    }
}
