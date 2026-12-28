<script lang="ts">
import { ref } from 'vue'

// All examples on a page share their messages, as in a real website. Only the example you use shows them.
const active = ref('')
</script>

<script setup lang="ts">
import { nextTick, onBeforeUnmount } from 'vue'
import Toast from './Toast.vue'
import { useToast } from './useToast'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The name of a variant: then it is only a few buttons. */
  title?: string
}>()
const here = props.title ?? ''

const { show, dismiss } = useToast()
const dialog = ref<HTMLDialogElement>()
const guest = ref('Ines Moreau')
let upload: ReturnType<typeof setTimeout> | undefined

function send(): void {
  show({ type: 'success', title: 'Invitations sent', text: '48 guests, on their way.' })
}

function remove(): void {
  show({
    title: 'Table 6 removed',
    text: 'Its four guests have no seat now.',
    action: { label: 'Undo', onClick: () => show({ type: 'success', title: 'Table 6 is back' }) },
  })
}

function uploadMenu(): void {
  clearTimeout(upload)
  show({ id: 'menu', type: 'loading', title: 'Uploading the menu', text: 'autumn-menu.pdf' })
  upload = setTimeout(() => show({ id: 'menu', type: 'success', title: 'Menu uploaded', text: 'Guests can see it now.' }), 2200)
}

function pay(): void {
  show({
    type: 'error',
    title: 'Payment declined',
    text: 'The bank refused the deposit for the flowers.',
    duration: 0,
    action: { label: 'Try again', onClick: () => show({ type: 'success', title: 'Deposit paid' }) },
  })
}

function saveGuest(): void {
  show({ type: 'warning', title: `${guest.value || 'This guest'} has no seat yet`, text: 'The change is saved.' })
}

async function tryIt(action: () => void): Promise<void> {
  if (active.value !== here) {
    clearTimeout(upload)
    dismiss()
    active.value = here
    await nextTick()
  }
  action()
}

onBeforeUnmount(() => {
  if (active.value !== here) return
  active.value = ''
  clearTimeout(upload)
  dismiss()
})
</script>

<template>
  <div v-if="title" class="buttons-only">
    <button type="button" @click="tryIt(send)">Success</button>
    <button type="button" @click="tryIt(remove)">With undo</button>
    <button type="button" @click="tryIt(uploadMenu)">Loading</button>
    <button type="button" @click="tryIt(pay)">Error</button>
    <Toast v-if="active === here" v-bind="settings" />
  </div>
  <div v-else class="demo">
    <header class="top">
      <svg class="table" viewBox="0 0 200 200" aria-hidden="true">
        <circle v-for="seat in 10" :key="seat" cx="100" cy="17" r="13" :transform="`rotate(${seat * 36} 100 100)`" :class="{ 'is-free': seat === 7 }" />
        <circle class="cloth" cx="100" cy="100" r="62" />
        <path class="stem" d="M100 128C98 108 104 96 100 78M101 106c10-2 16-8 18-18M100 98c-9-2-14-7-17-16" />
        <circle class="bloom" cx="100" cy="72" r="13" />
        <circle class="bloom" cx="121" cy="84" r="8" />
        <circle class="bloom" cx="81" cy="78" r="9" />
      </svg>
      <div>
        <h3 class="title">Harvest supper</h3>
        <p class="when">Saturday 4 October, 48 guests</p>
      </div>
    </header>

    <button type="button" class="row" @click="tryIt(send)">Send invitations <span>Success</span></button>
    <button type="button" class="row" @click="tryIt(remove)">Remove table 6 <span>With undo</span></button>
    <button type="button" class="row" @click="tryIt(uploadMenu)">Upload the menu <span>Loading</span></button>
    <button type="button" class="row" @click="tryIt(pay)">Pay the florist <span>Error, stays</span></button>
    <button type="button" class="row" @click="dialog?.showModal()">Edit a guest <span>In a dialog</span></button>

    <dialog ref="dialog" class="dialog" aria-label="Edit a guest">
      <form method="dialog" @submit="tryIt(saveGuest)">
        <label>Name <input v-model="guest" type="text" autocomplete="off"></label>
        <div class="buttons">
          <button type="button" @click="tryIt(saveGuest)">Save</button>
          <button type="submit">Save and close</button>
        </div>
      </form>
    </dialog>

    <Toast v-if="active === here" v-bind="settings" />
  </div>
</template>

<style scoped>
.buttons-only {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-content: center;
  justify-content: center;
  min-height: 220px;
  padding: 24px;
  border-radius: 16px;
  background: linear-gradient(120deg, light-dark(#ffd9c4, #2b1a14), light-dark(#ffb491, #4a2a1d) 40%, light-dark(#b9dbe3, #1d2f35));
}

.buttons-only > button {
  padding: 11px 20px;
  border: 0;
  border-radius: 99px;
  background: light-dark(rgb(14 14 14 / 12%), rgb(241 242 238 / 12%));
  color: light-dark(#0e0e0e, #f1f2ee);
  font: inherit;
  font-size: 16px;
  cursor: pointer;
}

.buttons-only > button:hover {
  background: light-dark(#0e0e0e, #f1f2ee);
  color: light-dark(#f1f2ee, #17130f);
}

.demo {
  padding: clamp(24px, 6vw, 48px) clamp(20px, 5vw, 40px);
  color: light-dark(#0e0e0e, #f1ece0);
}

.top {
  display: flex;
  gap: clamp(18px, 4vw, 32px);
  align-items: center;
  margin-bottom: 28px;
}

.table {
  flex: none;
  width: clamp(92px, 22vw, 148px);
  fill: light-dark(#b98d50, #d9b98a);
}

.table .is-free {
  fill: none;
  stroke: light-dark(#b98d50, #d9b98a);
  stroke-width: 2;
  stroke-dasharray: 5 5;
}

.table .cloth {
  fill: light-dark(#fff, #f1ece0);
}

.table .stem {
  fill: none;
  stroke: #3f5a3a;
  stroke-width: 3;
  stroke-linecap: round;
}

.table .bloom {
  fill: #d8552f;
}

.title {
  margin: 0;
  font-size: clamp(36px, 9vw, 64px);
  font-weight: 500;
  letter-spacing: -0.045em;
  line-height: 0.95;
}

.when {
  margin: 12px 0 0;
  font-size: 16px;
  opacity: 0.7;
}

.row {
  display: flex;
  gap: 16px;
  align-items: baseline;
  justify-content: space-between;
  width: 100%;
  padding: 15px 0;
  border: 0;
  border-top: 1px solid light-dark(#0e0e0e2e, #f1ece02e);
  background: none;
  color: inherit;
  font: inherit;
  font-size: clamp(20px, 5vw, 26px);
  letter-spacing: -0.02em;
  text-align: left;
  cursor: pointer;
  transition: padding 0.4s cubic-bezier(0.2, 0.9, 0.25, 1), color 0.2s ease;
}

.row span {
  flex: none;
  font-size: 14px;
  letter-spacing: 0;
  opacity: 0.65;
}

@media (hover: hover) {
  .row:hover {
    color: light-dark(#c4400f, #ff8a5e);
  }
}

.dialog {
  box-sizing: border-box;
  width: min(420px, 100vw - 40px);
  padding: 28px;
  border: 0;
  border-radius: 20px;
  background: light-dark(#fafaf8, #26231d);
  color: light-dark(#0e0e0e, #f1ece0);
}

.dialog::backdrop {
  background: rgb(0 0 0 / 0.6);
}

.dialog label {
  display: block;
  font-size: 15px;
}

.dialog input {
  box-sizing: border-box;
  width: 100%;
  margin-top: 8px;
  padding: 12px 14px;
  border: 1px solid light-dark(#0e0e0e66, #f1ece066);
  border-radius: 10px;
  background: none;
  color: inherit;
  font: inherit;
}

.buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 20px;
}

.buttons button {
  padding: 10px 18px;
  border: 1px solid light-dark(#0e0e0e, #f1ece0);
  border-radius: 99px;
  background: light-dark(#0e0e0e, #f1ece0);
  color: light-dark(#f1f2ee, #26231d);
  font: inherit;
  font-size: 16px;
  cursor: pointer;
}

.buttons button:last-child {
  background: none;
  color: inherit;
}

:is(.row, .buttons-only > button, .dialog input, .buttons button):focus-visible {
  outline: 2px solid #ff8a5e;
  outline-offset: 3px;
}

@media (prefers-reduced-motion: reduce) {
  .row {
    transition: none;
  }
}
</style>
