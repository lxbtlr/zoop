import type { DraftAttachment } from '@/state/store'

/** A file in the composer: uploading, or uploaded and not sent yet. */
export type Attachment = {
  id: number
  name: string
  image: boolean
  /** A local URL of a pasted or dropped image, for its tile. */
  preview?: string
  /** The uploaded file. Absent while the upload runs. */
  upload?: DraftAttachment
}

const IMAGE_NAME = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i

export const isImageName = (name: string) => IMAGE_NAME.test(name)

/** The markdown link of an uploaded file. Zulip shows a link to an image as a preview. */
export const attachmentLink = (a: DraftAttachment) => `[${a.filename.replace(/[[\]]/g, '')}](${a.url})`
