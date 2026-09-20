import type { Theme } from 'vitepress'
import DefaultTheme   from 'vitepress/theme-without-fonts'
import { h }          from 'vue'

import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/literata/opsz-italic.css'
import '@fontsource-variable/literata/opsz.css'
import '@fontsource/young-serif'

import 'virtual:tidemark-palette.css'
import './styles/tokens.css'
import './styles/base.css'

import monogram from '../../assets/logo.svg'
import wordmark from '../../assets/title.svg'

export default {
  extends : DefaultTheme,
  Layout  : () => h(DefaultTheme.Layout, null, {
    'home-hero-image'      : () => h('img', { alt: '', class: 'image-src', src: monogram }),
    'nav-bar-title-before' : () => h('img', { alt: 'tidemark', class: 'logo', src: wordmark })
  })
} satisfies Theme
