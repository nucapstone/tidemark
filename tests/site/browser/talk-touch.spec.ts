import { opened, test } from '../common/browser/fixtures.ts'
import { TOUCHED } from '../common/browser/talk-touch.ts'
import { stageRecording } from '../common/browser/talk-master.ts'
import { loaded } from '../common/browser/talk.ts'

test.skipIf(!stageRecording()).for(TOUCHED)(
  'keeps the $name controls working by touch on a 390 px phone',
  async ({ address, run }, { page }) => {
    await opened(page, address, 390, { touch: true })
    await loaded(page)
    await run(page)
  }
)
