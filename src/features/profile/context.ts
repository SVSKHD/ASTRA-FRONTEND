/** What every editable piece of the profile needs from the page, without prop drilling. */
import { inject, provide, ref, type InjectionKey, type Ref } from 'vue'

export interface ProfileCtx {
  /** the owner is editing (not a visitor, not the visitor preview) */
  editable: Ref<boolean>
  /** touch devices: edit buttons stay visible instead of appearing on hover */
  touchEdit: Ref<boolean>
  /** motion is reduced (system setting or the app's) */
  still: Ref<boolean>
}
const KEY: InjectionKey<ProfileCtx> = Symbol('profile')
export const provideProfileCtx = (c: ProfileCtx) => provide(KEY, c)
export const useProfileCtx = () => inject(KEY, { editable: ref(false), touchEdit: ref(false), still: ref(true) })
