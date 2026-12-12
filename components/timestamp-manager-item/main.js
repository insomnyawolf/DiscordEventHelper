import Component from "../component.js"
import Manager from "../timestamp-manager/main.js"

export default class TimestampEntry extends Component {
    SlotID = -1;

    Label = "";
    DatetimeLocal = '';

    /** @type {HTMLInputElement}  */
    #OffsetHours;
    /** @type {HTMLInputElement}  */
    #OffsetMinutes;

    /** @returns {number}  */
    get OffsetMinutes() {
        const hours = Number(this.#OffsetHours.value) || 0;
        const minutes = Number(this.#OffsetMinutes.value) || 0;
        const total = hours * 60 + minutes;
        return total;
    }

    /** @param {number} value */
    set OffsetMinutes(value) {
        const total = Math.abs(Math.round(value || 0));
        this.#OffsetHours.value = Math.floor(total / 60);
        this.#OffsetMinutes.value = total % 60;
    }

    /** @type {HTMLInputElement}  */
    #ModeInput;

    /** @returns {SlotMode}  */
    get Mode() { return this.#ModeInput.value; }

    /** @param {SlotMode} value */
    set Mode(value) {
        this.#ModeInput.value = value;

        if (value === SlotMode.Relative) {
            this.SetUiMode(true, false);
            return;
        }

        this.SetUiMode(false, true);
    }

    /** @type {TimestampEntry} */
    #ReferenceSlot = undefined

    get ReferenceSlot() { return this.#ReferenceSlot; }

    /** @param {TimestampEntry} Slot */
    set ReferenceSlot(ReferenceSlot) {

        let current = this.#ReferenceSlot;

        if (current === ReferenceSlot) {
            return;
        }

        if (current) {
            current.removeEventListener('time-change', this.ComputeFinalDate);
        }

        current = ReferenceSlot;

        if (current) {
            current.addEventListener('time-change', this.ComputeFinalDate);
        }

        this.#ReferenceSlot = current;

        this.ComputeFinalDate();

        const select = this.#ReferenceSelect;

        if (!ReferenceSlot) {
            select.selectedIndex = -1
            return;
        }

        select.value = ReferenceSlot.SlotID;

        this.ComputeFinalDate();
    }

    /** @type {HTMLInputElement} */
    #DateTimeInput;

    /** @type {Date} */
    get InputDate() {
        const ms = this.#DateTimeInput.value;
        return Number.isNaN(ms) ? null : new Date(ms);
    }

    /** @param {Date} date */
    set InputDate(date) {
        this.#DateTimeInput.value = this.ToLocalInputValue(date);
        this.ComputeFinalDate();
    }

    /** @type {HTMLInputElement} */
    #FinalDate;

    /** @type {Date} */
    get FinalDate() {
        const ms = this.#FinalDate.value;
        return Number.isNaN(ms) ? null : new Date(ms);
    }

    set FinalDate(date) {
        const fDat = this.#FinalDate;

        const val = this.ToLocalInputValue(date);

        if (fDat.value === val){
            return;
        }

        fDat.value = val;
    }

    /** @type {Manager} */
    Manager = undefined;

    Remove() {
        this.Manager.RemoveSlot(this);
        this.remove();
    }

    SetUiMode(fixed, relative) {
        this.#FixedGroup.hidden = fixed;
        this.#RelativeGroup.hidden = relative;

        this.#FixedGroup.hidden = false;
        this.#RelativeGroup.hidden = false;
    }

    GetValidReferenceSlots() {
        const slots = this.Manager.Slots.filter(i => i !== this);
        return slots;
    }

    FillReferenceOptions() {
        const Reference = this.#ReferenceSelect;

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
        const Select = this.#ReferenceSelect;
        const Selected = Select.selectedOptions[0].refValue;
        this.ReferenceSlot = Selected;
    }

    ComputeFinalDate() {
        const oldFinal = this.FinalDate;

        if (this.Mode === "fixed") {
            this.ComputeFinalDateAbsolute();
        }
        else if (this.Mode === "relative") {
            this.ComputeFinalDateRelative();
        }
        
        if (oldFinal.getTime() !== this.FinalDate.getTime()){
            console.log(this.FinalDate);
            this.OnTimeChanged();
        }
    }

    OnTimeChanged(){
        this.dispatchEvent(new CustomEvent('time-change'));
    }

    ComputeFinalDateAbsolute() {
        this.FinalDate = this.InputDate;
    }

    ComputeFinalDateRelative() {
        console.log("RecomputeRelativeTimestamps Called");

        const ref = this.#ReferenceSlot;

        const refTime = ref.FinalDate;

        if (!refTime) {
            this.InputDate = null;
            return;
        }

        this.FinalDate = new Date(refTime.getTime() + this.OffsetMinutes * 60_000 * this.Sign.value);
    }

    /** @type {HTMLElement} */
    #FixedGroup;
    /** @type {HTMLElement} */
    #RelativeGroup;

    /** @type {HTMLSelectElement} */
    #ReferenceSelect;
    /** @type {HTMLSelectElement} */
    #OffsetSignSelect;

    ComponentReady() {

        this.#RelativeGroup = this.DataRef.RelativeGroup;
        this.#FixedGroup = this.DataRef.FixedGroup;
        this.#ModeInput = this.DataRef.Mode;
        this.#OffsetHours = this.DataRef.OffsetHours;
        this.#OffsetMinutes = this.DataRef.OffsetMinutes;
        this.#FinalDate = this.DataRef.FinalDate;
        this.#DateTimeInput = this.DataRef.DateTimeInput;


        this.DataRef.DateTimeInput.addEventListener('change', () => this.ComputeFinalDate())
        this.DataRef.OffsetSignSelect.addEventListener('change', () => this.ComputeFinalDate());
        this.DataRef.OffsetHours.addEventListener('change', () => this.ComputeFinalDate());
        this.DataRef.OffsetMinutes.addEventListener('change', () => this.ComputeFinalDate());

        this.DataRef.RemoveSlot.addEventListener('click', () => this.Remove());
        this.DataRef.Mode.addEventListener('change', () => this.Mode = this.DataRef.Mode.value);

        this.#ReferenceSelect = this.DataRef.reference;
        this.#ReferenceSelect.addEventListener('focus', () => this.FillReferenceOptions());
        this.#ReferenceSelect.addEventListener('change', () => this.ChangeRelativeSlotCallback());

        this.#OffsetSignSelect = this.DataRef.OffsetSignSelect;
    }

    /** @param {Date} date  */
    ToLocalInputValue(date) {
        return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
            .toISOString()
            .slice(0, 16);
    }
}


/** @typedef {typeof SlotMode[keyof typeof SlotMode]} SlotMode */
export const SlotMode = Object.freeze({
    Fixed: 'fixed',
    Relative: 'relative',
});

// export function pad2(num) {
//     return String(num).padStart(2, '0');
// }

// export function datetimeLocalToUnix(datetimeLocal) {
//     if (!datetimeLocal) return null;
//     const ms = new Date(datetimeLocal).getTime();
//     if (Number.isNaN(ms)) return null;
//     return Math.floor(ms / 1000);
// }

// export function recomputeRelativeTimestamps(slots) {
//     const byId = new Map(
//         slots.map(function (s) {
//             return [s.id, s];
//         })
//     );

//     for (const slot of slots) {
//         if (slot.mode === 'relative') {
//             slot.datetimeLocal = '';
//         }
//     }

//     const maxPasses = Math.max(1, slots.length);
//     for (let pass = 0; pass < maxPasses; pass += 1) {
//         let changed = false;

//         for (const slot of slots) {
//             if (slot.mode !== 'relative') continue;
//             const ref = byId.get(slot.refId);
//             if (!ref || !ref.datetimeLocal) continue;

//             const baseMs = new Date(ref.datetimeLocal).getTime();
//             if (Number.isNaN(baseMs)) continue;

//             const offsetMs = (Number(slot.offsetMinutes) || 0) * 60 * 1000;
//             const nextVal = this.toLocalDatetimeInputValue(new Date(baseMs + offsetMs));

//             if (slot.datetimeLocal !== nextVal) {
//                 slot.datetimeLocal = nextVal;
//                 changed = true;
//             }
//         }

//         if (!changed) break;
//     }
// }

// export function splitOffsetMinutes(totalMinutes) {
//     const safe = Number.isFinite(Number(totalMinutes)) ? Math.trunc(Number(totalMinutes)) : 0;
//     const isNegative = safe < 0;
//     const absMins = Math.abs(safe);
//     return {
//         isNegative: isNegative,
//         hours: Math.floor(absMins / 60),
//         minutes: absMins % 60
//     };
// }

// export function combineOffsetMinutes(isNegative, hours, minutes) {
//     const h = Math.max(0, Math.trunc(Number(hours) || 0));
//     const m = Math.max(0, Math.trunc(Number(minutes) || 0));
//     const total = h * 60 + m;
//     return isNegative ? -total : total;
// }

// export function formatDiscordTag(slot, globalFormat, overrideStyle) {
//     const unix = datetimeLocalToUnix(slot.datetimeLocal);
//     if (!unix) {
//         return '[' + slot.id + ' unset]';
//     }
//     const style = overrideStyle || globalFormat || 'F';
//     return '<t:' + unix + ':' + style + '>';
// }