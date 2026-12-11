import Component from "../component.js"
import Manager from "../timestamp-manager/main.js"

export default class TimestampEntry extends Component {
    SlotID = -1;

    Label = "";
    DatetimeLocal = '';
    OffsetMinutes = 0;

    /** @type {SlotMode}  */
    #Mode = SlotMode.Relative;

    /** @type {SlotMode}  */
    get Mode() { return this.#Mode; }

    /** @param {SlotMode} value */
    set Mode(value) {
        if (this.#Mode === value) {
            return;
        }

        this.#Mode = value;

        if (value === SlotMode.Relative) {
            this.SetUiMode(true, false);
            return;
        }

        this.SetUiMode(false, true);
    }

    /** @type {TimestampEntry} */
    ReferenceSlot = undefined

    /** @type {Manager} */
    Manager = undefined;

    Remove() {
        this.Manager.RemoveSlot(this);
        this.remove();
    }

    SetUiMode(relative, fixed) {
        this.FixedGroup.hidden = fixed;
        this.RelativeGroup.hidden = relative;
    }

    GetValidReferenceSlots() {
        const slots = this.Manager.Slots.filter(i => i !== this);
        return slots;
    }

    FillReferenceOptions() {
        const Reference = this.ReferenceSelect;
        
        const current = Reference.value;

        const refs = this.GetValidReferenceSlots();

        const values = refs.map(ref => {
            const opt = new Option(ref.Label, ref.SlotID);
            opt.refValue = ref;
            return opt;
        });

        Reference.replaceChildren(...values);

        Reference.value = current;
    }
    
    ChangeRelativeSlotCallback() {
        
        const Select = this.ReferenceSelect;
        const Selected = Select.selectedOptions[0].refValue;

        console.log(Selected);
       
        this.ChangeRelativeSlot(Selected);
    }

    /** @param {TimestampEntry} Slot */
    ChangeRelativeSlot(Slot) {
        console.log(this.ReferenceSlot);
        if (this.ReferenceSlot === Slot){
            return;
        }

        this.ReferenceSlot = Slot;

        console.log(this.ReferenceSlot);

        const select = this.ReferenceSelect;

        if (!Slot){
            select.selectedIndex = -1
            return;
        }

        select.value = Slot.SlotID;

        console.log(select.value);

        this.RecomputeRelativeTimestamps();
    }

    RecomputeRelativeTimestamps() {

    }

    /** @type {HTMLElement} */
    FixedGroup;
    /** @type {HTMLElement} */
    RelativeGroup;
    /** @type {HTMLSelectElement} */
    ReferenceSelect;

    ComponentReady() {
        const dr = this.DataRef;

        this.RelativeGroup = this.DataRef.RelativeGroup;
        this.FixedGroup = this.DataRef.FixedGroup;

        this.DataRef.removeBtn.addEventListener('click', () => this.Remove());
        this.DataRef.Mode.addEventListener('change', () => this.Mode = this.DataRef.Mode.value);
        this.DataRef.Mode.addEventListener('change', () => this.Mode = this.DataRef.Mode.value);

        this.ReferenceSelect = this.DataRef.reference;
        this.ReferenceSelect.addEventListener('focus', () => this.FillReferenceOptions());
        this.ReferenceSelect.addEventListener('change', () => this.ChangeRelativeSlotCallback());
    }
}


/** @typedef {typeof SlotMode[keyof typeof SlotMode]} SlotMode */
export const SlotMode = Object.freeze({
    Fixed: 'fixed',
    Relative: 'relative',
});

export function pad2(num) {
    return String(num).padStart(2, '0');
}

export function toLocalDatetimeInputValue(dateObj) {
    if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) {
        return '';
    }
    return (
        dateObj.getFullYear() +
        '-' +
        pad2(dateObj.getMonth() + 1) +
        '-' +
        pad2(dateObj.getDate()) +
        'T' +
        pad2(dateObj.getHours()) +
        ':' +
        pad2(dateObj.getMinutes())
    );
}

export function datetimeLocalToUnix(datetimeLocal) {
    if (!datetimeLocal) return null;
    const ms = new Date(datetimeLocal).getTime();
    if (Number.isNaN(ms)) return null;
    return Math.floor(ms / 1000);
}



export function isDescendantOrSelf(slots, candidateId, targetId) {
    if (!candidateId || !targetId) return false;
    if (candidateId === targetId) return true;

    const byId = new Map(
        slots.map(function (s) {
            return [s.id, s];
        })
    );
    const visited = new Set();
    let current = byId.get(candidateId);

    while (current && current.mode === 'relative' && current.refId) {
        if (current.refId === targetId) return true;
        if (visited.has(current.id)) break;
        visited.add(current.id);
        current = byId.get(current.refId);
    }
    return false;
}

export function recomputeRelativeTimestamps(slots) {
    const byId = new Map(
        slots.map(function (s) {
            return [s.id, s];
        })
    );

    for (const slot of slots) {
        if (slot.mode === 'relative') {
            slot.datetimeLocal = '';
        }
    }

    const maxPasses = Math.max(1, slots.length);
    for (let pass = 0; pass < maxPasses; pass += 1) {
        let changed = false;

        for (const slot of slots) {
            if (slot.mode !== 'relative') continue;
            const ref = byId.get(slot.refId);
            if (!ref || !ref.datetimeLocal) continue;

            const baseMs = new Date(ref.datetimeLocal).getTime();
            if (Number.isNaN(baseMs)) continue;

            const offsetMs = (Number(slot.offsetMinutes) || 0) * 60 * 1000;
            const nextVal = toLocalDatetimeInputValue(new Date(baseMs + offsetMs));

            if (slot.datetimeLocal !== nextVal) {
                slot.datetimeLocal = nextVal;
                changed = true;
            }
        }

        if (!changed) break;
    }
}

export function splitOffsetMinutes(totalMinutes) {
    const safe = Number.isFinite(Number(totalMinutes)) ? Math.trunc(Number(totalMinutes)) : 0;
    const isNegative = safe < 0;
    const absMins = Math.abs(safe);
    return {
        isNegative: isNegative,
        hours: Math.floor(absMins / 60),
        minutes: absMins % 60
    };
}

export function combineOffsetMinutes(isNegative, hours, minutes) {
    const h = Math.max(0, Math.trunc(Number(hours) || 0));
    const m = Math.max(0, Math.trunc(Number(minutes) || 0));
    const total = h * 60 + m;
    return isNegative ? -total : total;
}

export function formatDiscordTag(slot, globalFormat, overrideStyle) {
    const unix = datetimeLocalToUnix(slot.datetimeLocal);
    if (!unix) {
        return '[' + slot.id + ' unset]';
    }
    const style = overrideStyle || globalFormat || 'F';
    return '<t:' + unix + ':' + style + '>';
}