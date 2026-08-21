// @ts-nocheck
/**
 * ClearCraft 纯 CSS 3D 皮肤预览器
 * 移植自 PHP 前端 public/app/js/skinviewer.js
 * 改动：去掉 window.SkinViewer 全局与 querySelector，改为 createSkinViewer(container, skinUrl)
 */

const _ELEMENTS = Symbol('elements')
const _SKIN = Symbol('skin')
const _ROTATE = Symbol('rotate')
const _SKIN_TYPE = Symbol('skinType')
const [_SKIN_TYPE_STEVE, _SKIN_TYPE_ALEX] = [Symbol('skinTypeSteve'), Symbol('skinTypeAlex')]
const _REFRESH_MAIN_ROTATE = Symbol('refreshMainRotate')

async function urlToBase64(src) {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = src
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  canvas.getContext('2d').drawImage(img, 0, 0)
  return canvas.toDataURL('image/png').split(',')[1]
}

const _TEXTURE_MAP = {
  head: {
    inner: [
      [8, 8, 8, 8],
      [24, 8, 8, 8],
      [0, 8, 8, 8],
      [16, 8, 8, 8],
      [8, 0, 8, 8],
      [16, 0, 8, 8],
    ],
    outer: [
      [40, 8, 8, 8],
      [56, 8, 8, 8],
      [32, 8, 8, 8],
      [48, 8, 8, 8],
      [40, 0, 8, 8],
      [48, 0, 8, 8],
    ],
  },
  underhead: {
    body: {
      inner: [
        [20, 20, 8, 12],
        [32, 20, 8, 12],
        [16, 20, 4, 12],
        [28, 20, 4, 12],
        [20, 16, 8, 4],
        [28, 16, 8, 4],
      ],
      outer: [
        [20, 36, 8, 12],
        [32, 36, 8, 12],
        [16, 36, 4, 12],
        [28, 36, 4, 12],
        [20, 32, 8, 4],
        [28, 32, 8, 4],
      ],
    },
    legs: {
      left: {
        inner: [
          [20, 52, 4, 12],
          [28, 52, 4, 12],
          [16, 52, 4, 12],
          [24, 52, 4, 12],
          [20, 48, 4, 4],
          [24, 48, 4, 4],
        ],
        outer: [
          [4, 52, 4, 12],
          [12, 52, 4, 12],
          [0, 52, 4, 12],
          [8, 52, 4, 12],
          [4, 48, 4, 4],
          [8, 48, 4, 4],
        ],
      },
      right: {
        inner: [
          [4, 20, 4, 12],
          [12, 20, 4, 12],
          [0, 20, 4, 12],
          [8, 20, 4, 12],
          [4, 16, 4, 4],
          [8, 16, 4, 4],
        ],
        outer: [
          [4, 36, 4, 12],
          [12, 36, 4, 12],
          [0, 36, 4, 12],
          [8, 36, 4, 12],
          [4, 32, 4, 4],
          [8, 32, 4, 4],
        ],
      },
    },
    arms: {
      left: {
        inner: [
          [36, 52, 4, 12],
          [44, 52, 4, 12],
          [32, 52, 4, 12],
          [40, 52, 4, 12],
          [36, 48, 4, 4],
          [40, 48, 4, 4],
        ],
        outer: [
          [52, 52, 4, 12],
          [60, 52, 4, 12],
          [48, 52, 4, 12],
          [56, 52, 4, 12],
          [52, 48, 4, 4],
          [56, 48, 4, 4],
        ],
      },
      left_alex: {
        inner: [
          [36, 52, 3, 12],
          [43, 52, 3, 12],
          [32, 52, 4, 12],
          [40, 52, 4, 12],
          [36, 48, 3, 4],
          [39, 48, 3, 4],
        ],
        outer: [
          [52, 52, 3, 12],
          [59, 52, 3, 12],
          [48, 52, 4, 12],
          [56, 52, 4, 12],
          [52, 48, 3, 4],
          [55, 48, 3, 4],
        ],
      },
      right: {
        inner: [
          [44, 20, 4, 12],
          [52, 20, 4, 12],
          [40, 20, 4, 12],
          [48, 20, 4, 12],
          [44, 16, 4, 4],
          [48, 16, 4, 4],
        ],
        outer: [
          [44, 36, 4, 12],
          [52, 36, 4, 12],
          [40, 36, 4, 12],
          [48, 36, 4, 12],
          [44, 32, 4, 4],
          [48, 32, 4, 4],
        ],
      },
      right_alex: {
        inner: [
          [44, 20, 3, 12],
          [51, 20, 3, 12],
          [40, 20, 4, 12],
          [48, 20, 4, 12],
          [44, 16, 3, 4],
          [47, 16, 3, 4],
        ],
        outer: [
          [44, 36, 3, 12],
          [51, 36, 3, 12],
          [40, 36, 4, 12],
          [48, 36, 4, 12],
          [44, 32, 3, 4],
          [47, 32, 3, 4],
        ],
      },
    },
  },
}

function initElement(container) {
  const elements = {}

  const skinContainer = document.createElement('div')
  skinContainer.classList.add('d-skin-container')
  elements.skinContainer = skinContainer

  const skinMain = document.createElement('div')
  skinMain.classList.add('d-skin-main')
  skinContainer.appendChild(skinMain)
  elements.skinMain = skinMain

  const skinMainRotate = document.createElement('div')
  skinMainRotate.classList.add('d-skin-main-rotate')
  skinMain.appendChild(skinMainRotate)
  elements.skinMainRotate = skinMainRotate

  const skinMainTranslate = document.createElement('div')
  skinMainTranslate.classList.add('d-skin-main-translate')
  skinMainRotate.appendChild(skinMainTranslate)
  elements.skinMainTranslate = skinMainTranslate

  const skinHead = document.createElement('div')
  skinHead.classList.add('d-skin-head')
  skinMainTranslate.appendChild(skinHead)
  elements.skinHead = skinHead

  const skinHeadInner = document.createElement('div')
  skinHeadInner.classList.add('d-skin-head-inner')
  skinHead.appendChild(skinHeadInner)
  elements.skinHeadInner = skinHeadInner

  const headInnerList = []
  for (let i = 0; i < 6; i++) {
    const temp = document.createElement('img')
    temp.classList.add('d-skin-head-inner-cover')
    temp.classList.add(`d-skin-head-inner-cover-${i}`)
    temp.classList.add(`d-cover-${i}`)
    headInnerList.push(temp)
    skinHeadInner.appendChild(temp)
  }
  elements.headInnerList = headInnerList

  const skinHeadOuter = document.createElement('div')
  skinHeadOuter.classList.add('d-skin-head-outer')
  skinHead.appendChild(skinHeadOuter)
  elements.skinHeadOuter = skinHeadOuter

  const headOuterList = []
  for (let i = 0; i < 6; i++) {
    const temp = document.createElement('img')
    temp.classList.add('d-skin-head-outer-cover')
    temp.classList.add(`d-skin-head-outer-cover-${i}`)
    temp.classList.add(`d-cover-${i}`)
    headOuterList.push(temp)
    skinHeadOuter.appendChild(temp)
  }
  elements.headOuterList = headOuterList

  const skinUnderHead = document.createElement('div')
  skinUnderHead.classList.add('d-skin-underhead')
  skinMainTranslate.appendChild(skinUnderHead)
  elements.skinUnderHead = skinUnderHead

  const skinBody = document.createElement('div')
  skinBody.classList.add('d-skin-body')
  skinUnderHead.appendChild(skinBody)
  elements.skinBody = skinBody

  const skinBodyInner = document.createElement('div')
  skinBodyInner.classList.add('d-skin-body-inner')
  skinBody.appendChild(skinBodyInner)
  elements.skinBodyInner = skinBodyInner

  const bodyInnerList = []
  for (let i = 0; i < 6; i++) {
    const temp = document.createElement('img')
    temp.classList.add('d-skin-body-inner-cover')
    temp.classList.add(`d-skin-body-inner-cover-${i}`)
    temp.classList.add(`d-body-cover-${i}`)
    bodyInnerList.push(temp)
    skinBodyInner.appendChild(temp)
  }
  elements.bodyInnerList = bodyInnerList

  const skinBodyOuter = document.createElement('div')
  skinBodyOuter.classList.add('d-skin-body-outer')
  skinBody.appendChild(skinBodyOuter)
  elements.skinBodyOuter = skinBodyOuter

  const bodyOuterList = []
  for (let i = 0; i < 6; i++) {
    const temp = document.createElement('img')
    temp.classList.add('d-skin-body-outer-cover')
    temp.classList.add(`d-skin-body-outer-cover-${i}`)
    temp.classList.add(`d-body-cover-${i}`)
    bodyOuterList.push(temp)
    skinBodyOuter.appendChild(temp)
  }
  elements.bodyOuterList = bodyOuterList

  const skinLegs = document.createElement('div')
  skinLegs.classList.add('d-skin-legs')
  skinUnderHead.appendChild(skinLegs)
  elements.skinLegs = skinLegs

  const skinLegLeft = document.createElement('div')
  skinLegLeft.classList.add('d-skin-leg-left')
  skinLegs.appendChild(skinLegLeft)
  elements.skinLegLeft = skinLegLeft

  const skinLegLeftInner = document.createElement('div')
  skinLegLeftInner.classList.add('d-skin-leg-left-inner')
  skinLegLeft.appendChild(skinLegLeftInner)
  elements.skinLegLeftInner = skinLegLeftInner

  const legLeftInnerList = []
  for (let i = 0; i < 6; i++) {
    const temp = document.createElement('img')
    temp.classList.add('d-skin-leg-left-inner-cover')
    temp.classList.add(`d-skin-leg-left-inner-cover-${i}`)
    temp.classList.add(`d-leg-cover-${i}`)
    legLeftInnerList.push(temp)
    skinLegLeftInner.appendChild(temp)
  }
  elements.legLeftInnerList = legLeftInnerList

  const skinLegLeftOuter = document.createElement('div')
  skinLegLeftOuter.classList.add('d-skin-leg-left-outer')
  skinLegLeft.appendChild(skinLegLeftOuter)
  elements.skinLegLeftOuter = skinLegLeftOuter

  const legLeftOuterList = []
  for (let i = 0; i < 6; i++) {
    const temp = document.createElement('img')
    temp.classList.add('d-skin-leg-left-outer-cover')
    temp.classList.add(`d-skin-leg-left-outer-cover-${i}`)
    temp.classList.add(`d-leg-cover-${i}`)
    legLeftOuterList.push(temp)
    skinLegLeftOuter.appendChild(temp)
  }
  elements.legLeftOuterList = legLeftOuterList

  const skinLegRight = document.createElement('div')
  skinLegRight.classList.add('d-skin-leg-right')
  skinLegs.appendChild(skinLegRight)
  elements.skinLegRight = skinLegRight

  const skinLegRightInner = document.createElement('div')
  skinLegRightInner.classList.add('d-skin-leg-right-inner')
  skinLegRight.appendChild(skinLegRightInner)
  elements.skinLegRightInner = skinLegRightInner

  const legRightInnerList = []
  for (let i = 0; i < 6; i++) {
    const temp = document.createElement('img')
    temp.classList.add('d-skin-leg-right-inner-cover')
    temp.classList.add(`d-skin-leg-right-inner-cover-${i}`)
    temp.classList.add(`d-leg-cover-${i}`)
    legRightInnerList.push(temp)
    skinLegRightInner.appendChild(temp)
  }
  elements.legRightInnerList = legRightInnerList

  const skinLegRightOuter = document.createElement('div')
  skinLegRightOuter.classList.add('d-skin-leg-right-outer')
  skinLegRight.appendChild(skinLegRightOuter)
  elements.skinLegRightOuter = skinLegRightOuter

  const legRightOuterList = []
  for (let i = 0; i < 6; i++) {
    const temp = document.createElement('img')
    temp.classList.add('d-skin-leg-right-outer-cover')
    temp.classList.add(`d-skin-leg-right-outer-cover-${i}`)
    temp.classList.add(`d-leg-cover-${i}`)
    legRightOuterList.push(temp)
    skinLegRightOuter.appendChild(temp)
  }
  elements.legRightOuterList = legRightOuterList

  const skinArms = document.createElement('div')
  skinArms.classList.add('d-skin-arms')
  skinUnderHead.appendChild(skinArms)
  elements.skinArms = skinArms

  const skinArmLeft = document.createElement('div')
  skinArmLeft.classList.add('d-skin-arm-left')
  skinArms.appendChild(skinArmLeft)
  elements.skinArmLeft = skinArmLeft

  const skinArmLeftInner = document.createElement('div')
  skinArmLeftInner.classList.add('d-skin-arm-left-inner')
  skinArmLeft.appendChild(skinArmLeftInner)
  elements.skinArmLeftInner = skinArmLeftInner

  const armLeftInnerList = []
  for (let i = 0; i < 6; i++) {
    const temp = document.createElement('img')
    temp.classList.add('d-skin-arm-left-inner-cover')
    temp.classList.add(`d-skin-arm-left-inner-cover-${i}`)
    temp.classList.add(`d-arm-cover-${i}`)
    armLeftInnerList.push(temp)
    skinArmLeftInner.appendChild(temp)
  }
  elements.armLeftInnerList = armLeftInnerList

  const skinArmLeftOuter = document.createElement('div')
  skinArmLeftOuter.classList.add('d-skin-arm-left-outer')
  skinArmLeft.appendChild(skinArmLeftOuter)
  elements.skinArmLeftOuter = skinArmLeftOuter

  const armLeftOuterList = []
  for (let i = 0; i < 6; i++) {
    const temp = document.createElement('img')
    temp.classList.add('d-skin-arm-left-outer-cover')
    temp.classList.add(`d-skin-arm-left-outer-cover-${i}`)
    temp.classList.add(`d-arm-cover-${i}`)
    armLeftOuterList.push(temp)
    skinArmLeftOuter.appendChild(temp)
  }
  elements.armLeftOuterList = armLeftOuterList

  const skinArmRight = document.createElement('div')
  skinArmRight.classList.add('d-skin-arm-right')
  skinArms.appendChild(skinArmRight)
  elements.skinArmRight = skinArmRight

  const skinArmRightInner = document.createElement('div')
  skinArmRightInner.classList.add('d-skin-arm-right-inner')
  skinArmRight.appendChild(skinArmRightInner)
  elements.skinArmRightInner = skinArmRightInner

  const armRightInnerList = []
  for (let i = 0; i < 6; i++) {
    const temp = document.createElement('img')
    temp.classList.add('d-skin-arm-right-inner-cover')
    temp.classList.add(`d-skin-arm-right-inner-cover-${i}`)
    temp.classList.add(`d-arm-cover-${i}`)
    armRightInnerList.push(temp)
    skinArmRightInner.appendChild(temp)
  }
  elements.armRightInnerList = armRightInnerList

  const skinArmRightOuter = document.createElement('div')
  skinArmRightOuter.classList.add('d-skin-arm-right-outer')
  skinArmRight.appendChild(skinArmRightOuter)
  elements.skinArmRightOuter = skinArmRightOuter

  const armRightOuterList = []
  for (let i = 0; i < 6; i++) {
    const temp = document.createElement('img')
    temp.classList.add('d-skin-arm-right-outer-cover')
    temp.classList.add(`d-skin-arm-right-outer-cover-${i}`)
    temp.classList.add(`d-arm-cover-${i}`)
    armRightOuterList.push(temp)
    skinArmRightOuter.appendChild(temp)
  }
  elements.armRightOuterList = armRightOuterList

  container.appendChild(skinContainer)

  return elements
}

const attachTexture = (element, skin, x, y, width, height) => {
  const cvs = document.createElement('canvas')
  cvs.width = width
  cvs.height = height
  const ctx = cvs.getContext('2d')
  ctx.drawImage(skin, x, y, width, height, 0, 0, width, height)
  element.src = cvs.toDataURL()
}

const _refreshTexture = (elementList, mapList, skin) => {
  for (let i = 0; i < 6; i++) {
    const map = mapList[i]
    attachTexture(elementList[i], skin, map[0], map[1], map[2], map[3])
  }
}

const refreshTexture = (elementList = {}, skin, skinType = _SKIN_TYPE_STEVE) => {
  _refreshTexture(elementList.headInnerList, _TEXTURE_MAP.head.inner, skin)
  _refreshTexture(elementList.headOuterList, _TEXTURE_MAP.head.outer, skin)
  _refreshTexture(elementList.bodyInnerList, _TEXTURE_MAP.underhead.body.inner, skin)
  _refreshTexture(elementList.bodyOuterList, _TEXTURE_MAP.underhead.body.outer, skin)
  _refreshTexture(elementList.legLeftInnerList, _TEXTURE_MAP.underhead.legs.left.inner, skin)
  _refreshTexture(elementList.legLeftOuterList, _TEXTURE_MAP.underhead.legs.left.outer, skin)
  _refreshTexture(elementList.legRightInnerList, _TEXTURE_MAP.underhead.legs.right.inner, skin)
  _refreshTexture(elementList.legRightOuterList, _TEXTURE_MAP.underhead.legs.right.outer, skin)
  if (skinType == _SKIN_TYPE_ALEX) {
    _refreshTexture(elementList.armLeftInnerList, _TEXTURE_MAP.underhead.arms.left_alex.inner, skin)
  } else {
    _refreshTexture(elementList.armLeftInnerList, _TEXTURE_MAP.underhead.arms.left.inner, skin)
  }
  if (skinType == _SKIN_TYPE_ALEX) {
    _refreshTexture(elementList.armLeftOuterList, _TEXTURE_MAP.underhead.arms.left_alex.outer, skin)
  } else {
    _refreshTexture(elementList.armLeftOuterList, _TEXTURE_MAP.underhead.arms.left.outer, skin)
  }
  if (skinType == _SKIN_TYPE_ALEX) {
    _refreshTexture(elementList.armRightInnerList, _TEXTURE_MAP.underhead.arms.right_alex.inner, skin)
  } else {
    _refreshTexture(elementList.armRightInnerList, _TEXTURE_MAP.underhead.arms.right.inner, skin)
  }
  if (skinType == _SKIN_TYPE_ALEX) {
    _refreshTexture(elementList.armRightOuterList, _TEXTURE_MAP.underhead.arms.right_alex.outer, skin)
  } else {
    _refreshTexture(elementList.armRightOuterList, _TEXTURE_MAP.underhead.arms.right.outer, skin)
  }
}

export class SkinViewer {
  static SKIN_TYPE = {
    STEVE: _SKIN_TYPE_STEVE,
    ALEX: _SKIN_TYPE_ALEX,
  }

  constructor(container, defaultSkin) {
    if (!container || !(container instanceof HTMLElement)) {
      throw new Error('container is required')
    }

    // 幂等保护：清掉容器内已存在的皮肤 DOM，避免 StrictMode/HMR 双挂载产生重复实例
    container.querySelectorAll('.d-skin-container').forEach((node) => node.remove())

    this[_ELEMENTS] = initElement(container)
    this[_SKIN_TYPE] = SkinViewer.SKIN_TYPE.STEVE
    this[_SKIN] = defaultSkin
    refreshTexture(this[_ELEMENTS], this[_SKIN], this[_SKIN_TYPE])

    this[_ROTATE] = {
      main: [0, 0, 0],
      head: [0, 0, 0],
      underhead: {
        left_arm: [0, 0, 0],
        right_arm: [0, 0, 0],
        left_leg: [0, 0, 0],
        right_leg: [0, 0, 0],
      },
    }
  }

  setSkinType(skinType) {
    if (skinType !== SkinViewer.SKIN_TYPE.STEVE && skinType !== SkinViewer.SKIN_TYPE.ALEX) return
    if (skinType === this[_SKIN_TYPE]) return

    this[_SKIN_TYPE] = skinType

    if (this[_SKIN_TYPE] == _SKIN_TYPE_ALEX) {
      this[_ELEMENTS].skinArms.classList.add('d-skin-arms-alex')
    } else {
      this[_ELEMENTS].skinArms.classList.remove('d-skin-arms-alex')
    }

    refreshTexture(this[_ELEMENTS], this[_SKIN], this[_SKIN_TYPE])
  }

  setSkin(skin) {
    if (!(skin instanceof HTMLCanvasElement) && !(skin instanceof HTMLImageElement)) {
      throw new Error('skin must be a canvas or image element')
    }
    this[_SKIN] = skin
    refreshTexture(this[_ELEMENTS], this[_SKIN], this[_SKIN_TYPE])
  }

  [_REFRESH_MAIN_ROTATE]() {
    let [rotateX, rotateY, rotateZ] = this[_ROTATE].main
    rotateX = rotateX % 360
    rotateY = rotateY % 360
    rotateZ = rotateZ % 360
    this[_ELEMENTS].skinMain.style.transform = `rotateX(${rotateX}deg) rotateY(${rotateY}deg) rotateZ(${rotateZ}deg)`
  }

  getMainRotate() {
    return this[_ROTATE].main
  }

  setMainRotate(x, y, z) {
    this[_ROTATE].main = [x, y, z]
    this[_REFRESH_MAIN_ROTATE]()
  }

  setMainRotateX(x) {
    this[_ROTATE].main[0] = x
    this[_REFRESH_MAIN_ROTATE]()
  }

  setMainRotateY(y) {
    this[_ROTATE].main[1] = y
    this[_REFRESH_MAIN_ROTATE]()
  }

  setMainRotateZ(z) {
    this[_ROTATE].main[2] = z
    this[_REFRESH_MAIN_ROTATE]()
  }

  resetMainRotate() {
    this[_ELEMENTS].skinMain.classList.add('d-skin-main-transition')
    this[_ROTATE].main = [0, 0, 0]
    this[_REFRESH_MAIN_ROTATE]()
    setTimeout(() => {
      this[_ELEMENTS].skinMain.classList.remove('d-skin-main-transition')
    }, 300)
  }
}

export async function createSkinViewer(container, skinUrl) {
  const base64Value = await urlToBase64(skinUrl)
  const defaultSkin = new Image()
  defaultSkin.src = 'data:image/png;base64,' + base64Value
  await new Promise((resolve) => {
    defaultSkin.onload = resolve
  })
  return new SkinViewer(container, defaultSkin)
}
