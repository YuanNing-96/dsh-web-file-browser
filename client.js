/**
 * Browser half of the DSH web file browser.
 *
 * Registers, in the DSH Web client:
 *   - audio and video document previewers (native <audio>/<video>, streamed
 *     from the Host half's byte-range route),
 *   - a "File browser" page tab for the right sidebar that can open any folder
 *     on the Host, go up one level, jump by path, and open files as previews,
 *   - an "Open in a new browser tab" action in the document preview toolbar.
 *
 * The plugin is Web-only: inside the desktop shell (or when window.dshDesktop
 * exists) nothing is registered.
 */
window.__ModuleLoader__.load({
  id: 'dsh-web-file-browser',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    /**
     * Per-tab view state. The Sidebar unmounts a tab body while another tab is
     * active, so remembering the folder and hidden-file choice here keeps the
     * browser where the reader left it when they switch back. It lives only for
     * this page session (no persisted layout or Session data is touched).
     */
    const viewMemory = new Map()
    /** Locale namespace for this plugin's own copy. */
    const NS = 'webFileBrowser'
    /** Tab type identity; also the key its body and title slots register under. */
    const TYPE_ID = 'dsh-web-file-browser'
    /** Page kind opened from the right sidebar guide. */
    const TYPE_KIND = 'web-file-browser'
    /** Document renderer ids. */
    const AUDIO_ID = 'dsh-web-file-browser/audio'
    const VIDEO_ID = 'dsh-web-file-browser/video'
    /** Same-origin routes served by the Host half. */
    const LIST_ROUTE = 'api/web-file-browser/list'
    const MEDIA_ROUTE = 'api/web-file-browser/media'
    const FILE_ROUTE = 'api/file'

    /** Suffixes served by the audio renderer. Keep in sync with the Host media map. */
    const AUDIO_EXTENSIONS = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus', 'weba']
    /** Suffixes served by the video renderer. */
    const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'webm', 'mov', 'ogv']
    /** Media types used when choosing between the media route and /api/file. */
    const MEDIA_TYPES = {
      mp3: true, wav: true, ogg: true, oga: true, m4a: true, aac: true, flac: true, opus: true, weba: true,
      mp4: true, m4v: true, webm: true, mov: true, ogv: true,
    }
    /** Suffixes drawn with the picture glyph in the file list. */
    const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg', 'avif', 'heic', 'heif', 'tif', 'tiff']
    /** Suffixes drawn with the text glyph in the file list. */
    const TEXT_EXTENSIONS = [
      'md', 'markdown', 'txt', 'json', 'jsonc', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'vue', 'py', 'java', 'go',
      'rs', 'c', 'h', 'cc', 'cpp', 'hpp', 'cs', 'css', 'scss', 'less', 'html', 'htm', 'xml', 'yaml', 'yml', 'toml',
      'ini', 'log', 'csv', 'tsv', 'sh', 'bash', 'zsh', 'ps1', 'bat', 'sql', 'diff', 'patch',
    ]

    const zh = {
      'type.label': '文件浏览',
      'guide.title': '文件浏览',
      'guide.description': '打开任意文件夹，浏览并预览图片、文本、音频和视频',
      'viewer.audio': '音频播放器',
      'viewer.video': '视频播放器',
      'media.loading': '正在准备媒体…',
      'media.failed': '浏览器无法播放这个文件。',
      'media.openInBrowser': '在浏览器打开',
      'action.openInBrowser': '在浏览器新标签页打开',
      'action.showInFileBrowser': '在文件浏览中显示',
      'browser.up': '上一级',
      'browser.home': '主目录',
      'browser.workspace': '会话工作区',
      'browser.refresh': '刷新',
      'browser.showHidden': '显示隐藏文件',
      'browser.hideHidden': '隐藏隐藏文件',
      'browser.pathLabel': '文件夹路径',
      'browser.pathPlaceholder': '输入文件夹路径后按回车',
      'browser.go': '前往',
      'browser.loading': '正在读取文件夹…',
      'browser.empty': '这个文件夹是空的',
      'browser.emptyWithHidden': '这个文件夹里没有可显示的文件（隐藏文件已隐藏）',
      'browser.loaded': '已加载 {count} 项',
      'browser.truncated': '只显示前 {shown} 项，共 {total} 项',
      'browser.retry': '重试',
      'browser.goHome': '回到主目录',
      'browser.back': '返回上一个文件夹',
      'browser.folder': '文件夹',
      'browser.file': '文件',
      'browser.reloadPage': '刷新页面',
      'error.boundary': '文件浏览页面出错了',
      'error.invalid-path': '路径无效，必须是文件夹的绝对路径',
      'error.not-found': '这个文件夹不存在',
      'error.not-directory': '这个路径不是文件夹',
      'error.permission-denied': '没有权限读取这个文件夹',
      'error.not-regular-file': '这不是普通文件',
      'error.unsupported-media-type': '不支持的媒体格式',
      'error.internal': '读取失败',
      'error.network': '无法连接 DSH 服务',
      'error.aborted': '已取消',
    }
    const en = {
      'type.label': 'File browser',
      'guide.title': 'File browser',
      'guide.description': 'Open any folder and preview images, text, audio and video',
      'viewer.audio': 'Audio player',
      'viewer.video': 'Video player',
      'media.loading': 'Preparing media…',
      'media.failed': 'The browser cannot play this file.',
      'media.openInBrowser': 'Open in browser',
      'action.openInBrowser': 'Open in a new browser tab',
      'action.showInFileBrowser': 'Show in file browser',
      'browser.up': 'Parent folder',
      'browser.home': 'Home folder',
      'browser.workspace': 'Session folder',
      'browser.refresh': 'Refresh',
      'browser.showHidden': 'Show hidden files',
      'browser.hideHidden': 'Hide hidden files',
      'browser.pathLabel': 'Folder path',
      'browser.pathPlaceholder': 'Type a folder path and press Enter',
      'browser.go': 'Go',
      'browser.loading': 'Reading folder…',
      'browser.empty': 'This folder is empty',
      'browser.emptyWithHidden': 'Nothing to show in this folder (hidden files are hidden)',
      'browser.loaded': '{count} items',
      'browser.truncated': 'Showing the first {shown} of {total} entries',
      'browser.retry': 'Retry',
      'browser.goHome': 'Go to home folder',
      'browser.back': 'Back to last folder',
      'browser.folder': 'folder',
      'browser.file': 'file',
      'browser.reloadPage': 'Reload page',
      'error.boundary': 'The file browser hit an error',
      'error.invalid-path': 'Invalid path; enter an absolute folder path',
      'error.not-found': 'This folder does not exist',
      'error.not-directory': 'This path is not a folder',
      'error.permission-denied': 'No permission to read this folder',
      'error.not-regular-file': 'Not a regular file',
      'error.unsupported-media-type': 'Unsupported media format',
      'error.internal': 'Could not read the folder',
      'error.network': 'Cannot reach the DSH service',
      'error.aborted': 'Cancelled',
    }

    const PAGE_CSS = `
.dwfb-page{display:flex;flex:1 1 auto;flex-direction:column;height:100%;min-height:0;min-width:0;color:var(--dsw-alias-label-primary);font-size:var(--dsh-content-font-size-secondary,13px);line-height:1.5;}
.dwfb-header{display:flex;flex-direction:column;gap:8px;padding:10px 12px 8px;border-bottom:0.5px solid var(--dsw-alias-border-l2);}
.dwfb-toolbar{display:flex;align-items:center;gap:2px;min-height:28px;}
.dwfb-tool{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;}
.dwfb-tool:hover:not(:disabled){background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);}
.dwfb-tool:disabled{opacity:.4;cursor:default;}
.dwfb-tool[aria-pressed="true"]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-brand-primary);}
.dwfb-tool:focus-visible,.dwfb-row:focus-visible,.dwfb-path:focus-visible,.dwfb-go:focus-visible,.dwfb-retry:focus-visible,.dwfb-open-action:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px;}
.dwfb-pathform{display:flex;align-items:center;gap:6px;min-width:0;}
.dwfb-path{flex:1 1 auto;min-width:0;height:28px;box-sizing:border-box;padding:0 8px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;}
.dwfb-path::placeholder{color:var(--dsw-alias-label-secondary);}
.dwfb-go{flex:none;height:28px;padding:0 10px;border:0;border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer;}
.dwfb-go:hover{opacity:.85;}
.dwfb-body{flex:1 1 auto;min-height:0;overflow:auto;padding:4px 6px 12px;}
.dwfb-list{display:flex;flex-direction:column;gap:1px;margin:0;padding:0;list-style:none;}
.dwfb-row{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:5px 6px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;}
.dwfb-row:hover{background:var(--dsw-alias-bg-layer-1);}
.dwfb-row[data-dwfb-hidden="true"]{opacity:.6;}
.dwfb-row[data-dwfb-selected="true"]{background:var(--dsw-alias-bg-layer-2);box-shadow:inset 2px 0 0 var(--dsw-alias-brand-primary);}
.dwfb-row[data-dwfb-selected="true"] .dwfb-row-name{font-weight:600;}
.dwfb-row-icon{display:inline-flex;flex:none;align-items:center;justify-content:center;width:18px;height:18px;color:var(--dsw-alias-label-secondary);}
.dwfb-row-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.dwfb-row-size{flex:none;color:var(--dsw-alias-label-secondary);font-size:11px;font-variant-numeric:tabular-nums;}
.dwfb-status,.dwfb-empty{padding:18px 16px;color:var(--dsw-alias-label-secondary);}
.dwfb-note{margin:0;padding:8px 8px 4px;color:var(--dsw-alias-label-secondary);font-size:12px;}
.dwfb-error-box{display:flex;flex-direction:column;gap:10px;padding:18px 16px;}
.dwfb-error-line{margin:0;color:var(--dsw-alias-state-error-primary);}
.dwfb-error-actions{display:flex;gap:8px;}
.dwfb-retry{height:28px;padding:0 10px;border:0;border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer;}
.dwfb-retry:hover{opacity:.85;}
.dwfb-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;}
`
    const MEDIA_CSS = `
.dwfb-media{display:flex;flex-direction:column;align-items:stretch;gap:10px;box-sizing:border-box;padding:16px;min-width:0;}
.dwfb-media audio{width:100%;}
.dwfb-media video{width:100%;max-height:70vh;border-radius:8px;background:var(--dsw-alias-bg-layer-1);}
.dwfb-media .dwfb-status{padding:0;color:var(--dsw-alias-label-secondary);font-size:13px;}
.dwfb-media .dwfb-media-error{color:var(--dsw-alias-state-error-primary);}
.dwfb-link{color:var(--dsw-alias-brand-primary);}
`
    const ACTION_CSS = `
.dwfb-open-action{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;text-decoration:none;cursor:pointer;}
.dwfb-open-action:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);}
.dwfb-open-action:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px;}
`
    const EMPTY_ACTION_CSS = `
.dwfb-empty-action{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border:0;border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;text-decoration:none;cursor:pointer;}
.dwfb-empty-action:hover{opacity:.85;}
.dwfb-empty-action:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px;}
`

    // ---------------------------------------------------------------------
    // Small helpers
    // ---------------------------------------------------------------------

    function extensionOf(name) {
      const clean = name.replaceAll('\\', '/')
      const base = clean.slice(clean.lastIndexOf('/') + 1).toLowerCase()
      const dot = base.lastIndexOf('.')
      return dot <= 0 || dot === base.length - 1 ? '' : base.slice(dot + 1)
    }

    function formatSize(bytes) {
      if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return ''
      if (bytes < 1024) return `${bytes} B`
      const units = ['KB', 'MB', 'GB', 'TB']
      let value = bytes
      let index = -1
      do {
        value /= 1024
        index += 1
      } while (value >= 1024 && index < units.length - 1)
      return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[index]}`
    }

    /** Last segment of a host path in either separator spelling. */
    function baseName(path) {
      const value = String(path)
      const trimmed = value.replace(/[\\/]+$/u, '')
      if (trimmed === '') {
        if (value === '') return ''
        return value[0] === '\\' ? '\\' : '/'
      }
      const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
      return trimmed.slice(index + 1)
    }

    /** Directory part of a host absolute path, preserving its separator spelling. */
    function parentDirectory(path) {
      const value = String(path)
      const index = Math.max(value.lastIndexOf('/'), value.lastIndexOf('\\'))
      if (index < 0) return '/'
      const separator = value[index]
      const directory = value.slice(0, index)
      if (directory === '') return separator
      if (/^[A-Za-z]:$/u.test(directory)) return `${directory}${separator}`
      return directory
    }

    /** Index of the highlighted row: exact path first, then the same filename. */
    function selectedIndexIn(entries, selectedPath) {
      if (typeof selectedPath !== 'string') return -1
      const exact = entries.findIndex(entry => entry.path === selectedPath)
      if (exact >= 0) return exact
      const name = baseName(selectedPath)
      return name === '' ? -1 : entries.findIndex(entry => entry.name === name && entry.type === 'file')
    }

    /** Resolve a same-origin API route against the app's base URL. */
    function appUrl(route, path) {
      const query = path === undefined ? '' : `?path=${encodeURIComponent(path)}`
      return new URL(`${route}${query}`, document.baseURI).href
    }

    function mediaUrl(path) {
      return appUrl(MEDIA_ROUTE, path)
    }

    /** Audio/video files use the byte-range route; everything else uses DSH's file route. */
    function browserFileUrl(path) {
      const extension = extensionOf(path)
      return Object.hasOwn(MEDIA_TYPES, extension) ? mediaUrl(path) : appUrl(FILE_ROUTE, path)
    }

    /** Build the `dsh-resource://file/session/<sessionId>/<path>` address used by preview tabs. */
    function sessionFileAddress(sessionId, path) {
      const encodeSegment = segment => encodeURIComponent(segment).replace(/%3A/gi, ':')
      const encodePath = value => value.split('/').map(encodeSegment).join('/')
      const normalized = path.replaceAll('\\', '/').replace(/^(?:\.\/)+/, '')
      return `dsh-resource://file/session/${encodeSegment(sessionId)}/${encodePath(normalized)}`
    }

    /** Read the Session directory exactly as DSH's own file views do. */
    function sessionDirectory(state, sessionId) {
      const projectedString = (values, key) => {
        if (values === null || typeof values !== 'object') return undefined
        const value = values[key]
        return typeof value === 'string' ? value : undefined
      }
      return projectedString(state?.projectionsBySession?.[sessionId]?.values, 'workingDirectory')
        ?? projectedString(state?.byId?.[sessionId]?.projectionValues, 'workingDirectory')
        ?? state?.byId?.[sessionId]?.cwd
    }

    function errorText(t, code) {
      const key = `error.${code}`
      const message = t(key)
      return message === key ? t('error.internal') : message
    }

    // ---------------------------------------------------------------------
    // Icons (plain SVG, currentColor, no module dependencies)
    // ---------------------------------------------------------------------

    function Svg({ size = 16, className, style, children }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round',
        className, style, 'aria-hidden': true, focusable: false,
      }, children)
    }

    function IconFolder(props) {
      return h(Svg, props, h('path', { d: 'M1.8 4.5c0-.83.67-1.5 1.5-1.5h2.9l1.4 1.8h4.9c.83 0 1.5.67 1.5 1.5v5.5c0 .83-.67 1.5-1.5 1.5h-9c-.83 0-1.5-.67-1.5-1.5z' }))
    }
    function IconFile(props) {
      return h(Svg, props, h('path', { d: 'M4 2h5l3 3v9H4z' }), h('path', { d: 'M9 2v3h3' }))
    }
    function IconImage(props) {
      return h(Svg, props,
        h('rect', { x: 1.8, y: 2.8, width: 12.4, height: 10.4, rx: 1.5 }),
        h('circle', { cx: 5.4, cy: 6.2, r: 1.1 }),
        h('path', { d: 'M2.6 11.4l3.2-2.9 2.6 2.3 2.1-1.8 3 2.4' }))
    }
    function IconAudio(props) {
      return h(Svg, props,
        h('path', { d: 'M6 12.1V4.3l6-1.4v7.6' }),
        h('circle', { cx: 4.4, cy: 12.1, r: 1.6 }),
        h('circle', { cx: 10.4, cy: 10.5, r: 1.6 }))
    }
    function IconVideo(props) {
      return h(Svg, props,
        h('rect', { x: 1.8, y: 3.2, width: 12.4, height: 9.6, rx: 1.5 }),
        h('path', { d: 'M6.6 5.9l4 2.1-4 2.1z' }))
    }
    function IconText(props) {
      return h(Svg, props, h('path', { d: 'M3 4.2h10M3 8h10M3 11.8h6.2' }))
    }
    function IconUp(props) {
      return h(Svg, props, h('path', { d: 'M8 13V3M4 7l4-4 4 4' }))
    }
    function IconHome(props) {
      return h(Svg, props, h('path', { d: 'M2.2 7.6L8 2.4l5.8 5.2M3.7 6.5v7h8.6v-7' }))
    }
    function IconRefresh(props) {
      return h(Svg, props, h('path', { d: 'M13 8a5 5 0 1 1-1.5-3.6M13 2.6v3.2h-3.2' }))
    }
    function IconEye(props) {
      return h(Svg, props,
        h('path', { d: 'M1.5 8s2.4-4.2 6.5-4.2S14.5 8 14.5 8s-2.4 4.2-6.5 4.2S1.5 8 1.5 8z' }),
        h('circle', { cx: 8, cy: 8, r: 1.9 }))
    }
    function IconExternal(props) {
      return h(Svg, props,
        h('path', { d: 'M7 3H3.5C2.67 3 2 3.67 2 4.5v8c0 .83.67 1.5 1.5 1.5h8c.83 0 1.5-.67 1.5-1.5V9' }),
        h('path', { d: 'M9.5 2H14v4.5' }),
        h('path', { d: 'M14 2L7.5 8.5' }))
    }

    /** Colored folder-plus-play glyph used by the guide card and plugin artwork. */
    function BrowserGlyph({ size = 24, className }) {
      return h('svg', {
        xmlns: 'http://www.w3.org/2000/svg', width: size, height: size, viewBox: '0 0 36 36',
        className, 'aria-hidden': true, focusable: false,
      },
      h('g', { transform: 'translate(18 18) scale(0.8) translate(-18 -18)' },
        h('path', { d: 'M3.5 12.2C3.5 10.85 4.6 9.75 5.95 9.75H13.1L15.45 12.75H29.9C31.25 12.75 32.35 13.85 32.35 15.2V26.05C32.35 27.4 31.25 28.5 29.9 28.5H5.95C4.6 28.5 3.5 27.4 3.5 26.05Z', fill: '#DCA23E' }),
        h('circle', { cx: 26, cy: 24.6, r: 6.4, fill: '#2E6FB7' }),
        h('path', { d: 'M24.2 21.5L29.2 24.6L24.2 27.7Z', fill: '#FFFFFF' })))
    }

    function entryIcon(entry) {
      if (entry.type === 'directory') return IconFolder
      const extension = extensionOf(entry.name)
      if (IMAGE_EXTENSIONS.includes(extension)) return IconImage
      if (AUDIO_EXTENSIONS.includes(extension)) return IconAudio
      if (VIDEO_EXTENSIONS.includes(extension)) return IconVideo
      if (TEXT_EXTENSIONS.includes(extension)) return IconText
      return IconFile
    }

    // ---------------------------------------------------------------------
    // Document previewers: audio and video
    // ---------------------------------------------------------------------

    function mediaDefinition(id, extensions, title) {
      return {
        id,
        extensions,
        binaryExtensions: extensions,
        priority: 'extension',
        title,
        loading: 'renderer',
        wrap: false,
      }
    }

    /**
     * In-panel audio/video player. The element streams from the Host media route
     * so playback seeks without loading the whole file into the tab.
     */
    function MediaBody(props) {
      const { resourceAddress, content, t, useResource } = props
      const meta = useResource(resourceAddress)
      const value = meta?.value
      const absolutePath = value !== null && typeof value === 'object' && typeof value.absolutePath === 'string'
        ? value.absolutePath
        : undefined
      const version = value !== null && typeof value === 'object' && typeof value.version === 'string'
        ? value.version
        : undefined
      const [failed, setFailed] = useState(false)
      const revision = content.kind === 'renderer' ? content.revision : -1
      useEffect(() => {
        if (content.kind === 'renderer' && version !== undefined) content.loaded(version)
      }, [content, version])
      useEffect(() => { setFailed(false) }, [absolutePath, revision])

      const decoded = resourceAddress.slice(resourceAddress.lastIndexOf('/') + 1)
      let name = decoded
      try { name = decodeURIComponent(decoded) } catch { /* keep the raw segment */ }
      const isVideo = VIDEO_EXTENSIONS.includes(extensionOf(name))
      const element = isVideo ? 'video' : 'audio'
      const style = h('style', null, MEDIA_CSS)
      if (absolutePath === undefined) {
        return h('div', { className: 'dwfb-media', 'data-dwfb-media-kind': element }, style,
          h('p', { className: 'dwfb-status' }, t('media.loading')))
      }
      const url = mediaUrl(absolutePath)
      return h('div', { className: 'dwfb-media', 'data-dwfb-media-kind': element }, style,
        h(element, {
          key: `${url}:${revision}`,
          src: url,
          controls: true,
          preload: 'metadata',
          playsInline: true,
          className: isVideo ? 'dwfb-video' : 'dwfb-audio',
          'aria-label': name,
          'data-dwfb-media': element,
          onError: () => { setFailed(true) },
        }),
        failed
          ? h('p', { className: 'dwfb-status dwfb-media-error', role: 'alert' },
            t('media.failed'), ' ',
            h('a', { className: 'dwfb-link', href: browserFileUrl(absolutePath), target: '_blank', rel: 'noopener noreferrer' }, t('media.openInBrowser')))
          : null)
    }

    // ---------------------------------------------------------------------
    // Preview toolbar action: open in a new browser tab
    // ---------------------------------------------------------------------

    function OpenInBrowserAction({ absolutePath, t }) {
      const label = t('action.openInBrowser')
      return h(React.Fragment, null,
        h('style', null, ACTION_CSS),
        h('a', {
          className: 'dwfb-open-action',
          href: browserFileUrl(absolutePath),
          target: '_blank',
          rel: 'noopener noreferrer',
          title: label,
          'aria-label': label,
          'data-web-file-browser-open': true,
        }, h(IconExternal, { size: 16 })))
    }

    /**
     * Labeled fallback in DSH's unsupported-preview empty state, so an archive
     * or database still has an obvious way out even when the file type has no
     * previewer at all.
     */
    function OpenInBrowserEmptyAction({ absolutePath, t }) {
      const label = t('action.openInBrowser')
      return h(React.Fragment, null,
        h('style', null, EMPTY_ACTION_CSS),
        h('a', {
          className: 'dwfb-empty-action',
          href: browserFileUrl(absolutePath),
          target: '_blank',
          rel: 'noopener noreferrer',
          title: label,
          'data-web-file-browser-open-empty': true,
        }, h(IconExternal, { size: 16 }), label))
    }

    /** Toolbar button that opens a fresh file-browser tab at this file. */
    function RevealInFileBrowserAction({ absolutePath, t, revealInFileBrowser }) {
      const label = t('action.showInFileBrowser')
      return h(React.Fragment, null,
        h('style', null, ACTION_CSS),
        h('button', {
          type: 'button',
          className: 'dwfb-open-action',
          title: label,
          'aria-label': label,
          'data-web-file-browser-reveal': true,
          onClick: event => { revealInFileBrowser(absolutePath, event.currentTarget) },
        }, h(IconFolder, { size: 16 })))
    }

    /** Labeled sibling of the toolbar button for unsupported previews. */
    function RevealInFileBrowserEmptyAction({ absolutePath, t, revealInFileBrowser }) {
      const label = t('action.showInFileBrowser')
      return h(React.Fragment, null,
        h('style', null, EMPTY_ACTION_CSS),
        h('button', {
          type: 'button',
          className: 'dwfb-empty-action',
          title: label,
          'data-web-file-browser-reveal-empty': true,
          onClick: event => { revealInFileBrowser(absolutePath, event.currentTarget) },
        }, h(IconFolder, { size: 16 }), label))
    }

    // ---------------------------------------------------------------------
    // Right-sidebar page: file browser
    // ---------------------------------------------------------------------

    function FileBrowserTitle({ useTabInfo, t }) {
      const { tab } = useTabInfo()
      const navigation = tab.navigation
      const params = navigation !== null && typeof navigation === 'object' ? navigation.params : undefined
      let label = t('type.label')
      if (params !== null && typeof params === 'object') {
        if (typeof params.select === 'string') label = baseName(params.select)
        else if (typeof params.path === 'string') label = baseName(params.path)
      }
      return h(React.Fragment, null,
        h(IconFolder, { size: 16, style: { marginRight: 6 } }),
        label)
    }

    function ToolButton({ label, disabled, pressed, onClick, children }) {
      return h('button', {
        type: 'button',
        className: 'dwfb-tool',
        title: label,
        'aria-label': label,
        ...(disabled === undefined ? {} : { disabled }),
        ...(pressed === undefined ? {} : { 'aria-pressed': pressed }),
        onClick,
        'data-dwfb-tool': true,
      }, children)
    }

    function FileBrowserBody(props) {
      const { sessionId, useSessions, useTabInfo, t } = props
      const { tab, panel } = useTabInfo()
      const cwd = useSessions(sessions => sessionDirectory(sessions, sessionId))
      const navigation = tab.navigation
      const navParams = navigation !== null && typeof navigation === 'object'
        && navigation.params !== null && typeof navigation.params === 'object' ? navigation.params : undefined
      const paramPath = navParams !== undefined && typeof navParams.path === 'string' ? navParams.path : undefined
      const paramSelect = navParams !== undefined && typeof navParams.select === 'string' ? navParams.select : undefined
      const remembered = viewMemory.get(tab.id)
      const initialPath = paramPath ?? remembered?.path ?? cwd ?? null
      const [path, setPath] = useState(initialPath)
      const touched = useRef(paramPath !== undefined || remembered?.path !== undefined || cwd !== undefined)
      const [revision, setRevision] = useState(0)
      const [listing, setListing] = useState({ status: 'loading' })
      const [jump, setJump] = useState(typeof initialPath === 'string' ? initialPath : '')
      const [showHidden, setShowHidden] = useState(
        remembered?.showHidden === true || (paramSelect !== undefined && baseName(paramSelect).startsWith('.')))
      const [selectedPath, setSelectedPath] = useState(
        paramSelect ?? (typeof remembered?.selectedPath === 'string' ? remembered.selectedPath : undefined))
      const [activeIndex, setActiveIndex] = useState(0)
      const [lastGoodPath, setLastGoodPath] = useState(
        typeof remembered?.path === 'string' ? remembered.path : undefined)
      const inputRef = useRef(null)
      const bodyRef = useRef(null)
      const rowRefs = useRef([])
      const pendingFocus = useRef(false)
      // A fresh reveal tab focuses and scrolls to its file once; a remount only
      // restores the remembered scroll position.
      const pendingSelect = useRef(remembered === undefined ? paramSelect : undefined)
      const scrollRestored = useRef(false)

      const storeView = useCallback(patch => {
        viewMemory.set(tab.id, { ...(viewMemory.get(tab.id) ?? {}), ...patch })
      }, [tab.id])

      // Remember where this tab is browsing so switching to a preview and back
      // keeps the folder, the hidden-file choice, the highlighted file, and the
      // scroll position.
      useEffect(() => {
        storeView({ path, showHidden, selectedPath })
      }, [storeView, path, showHidden, selectedPath])

      // A Session directory can arrive after this page mounts; adopt it once
      // while the reader has not navigated yet.
      useEffect(() => {
        if (touched.current || cwd === undefined) return
        touched.current = true
        setPath(cwd)
      }, [cwd])

      useEffect(() => {
        const controller = new AbortController()
        let active = true
        setListing(previous => previous.status === 'ready' && previous.path === path ? previous : { status: 'loading' })
        fetch(appUrl(LIST_ROUTE, path === null ? undefined : path), {
          signal: controller.signal,
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
        }).then(async response => {
          const body = await response.json().catch(() => undefined)
          if (!active) return
          if (!response.ok) {
            setListing({ status: 'error', code: body && typeof body.error === 'string' ? body.error : 'internal' })
            return
          }
          if (body === null || typeof body !== 'object' || typeof body.path !== 'string' || !Array.isArray(body.entries)) {
            setListing({ status: 'error', code: 'internal' })
            return
          }
          setListing({ status: 'ready', ...body })
          setLastGoodPath(body.path)
          // The default (home) listing names the real folder; keep the state in
          // sync so a refresh re-lists the same folder instead of re-defaulting.
          if (path === null) setPath(body.path)
          // A response never overwrites what the reader is typing.
          if (document.activeElement !== inputRef.current) setJump(body.path)
        }, error => {
          if (!active || controller.signal.aborted) return
          setListing({ status: 'error', code: 'network' })
        })
        return () => {
          active = false
          controller.abort()
        }
      }, [path, revision])

      const navigate = useCallback((next, focusFirst) => {
        touched.current = true
        pendingFocus.current = focusFirst === true
        pendingSelect.current = undefined
        setSelectedPath(undefined)
        // An explicit navigation starts at the top; remount restoration above
        // is only for returning to a tab.
        scrollRestored.current = true
        if (bodyRef.current !== null) bodyRef.current.scrollTop = 0
        setPath(next)
      }, [])
      const refresh = useCallback(() => { setRevision(value => value + 1) }, [])
      const goUp = useCallback(() => {
        if (listing.status === 'ready' && typeof listing.parent === 'string') navigate(listing.parent)
      }, [listing, navigate])
      const goHome = useCallback(() => {
        const home = listing.status === 'ready' && typeof listing.home === 'string' ? listing.home : null
        navigate(home)
      }, [listing, navigate])
      const goWorkspace = useCallback(() => {
        if (cwd !== undefined) navigate(cwd)
      }, [cwd, navigate])
      const goBack = useCallback(() => {
        if (lastGoodPath !== undefined) navigate(lastGoodPath)
      }, [lastGoodPath, navigate])
      const goJump = useCallback(event => {
        event.preventDefault()
        const target = jump.trim()
        if (target === '') return
        if (target === (listing.status === 'ready' ? listing.path : path)) {
          pendingFocus.current = false
          setRevision(value => value + 1)
        } else {
          navigate(target)
        }
      }, [jump, listing, path, navigate])
      const openFile = useCallback(absolutePath => {
        const address = sessionFileAddress(sessionId, absolutePath)
        if (panel.isFloating) tab.actions.openResource(address)
        else tab.actions.openResource(address, { paneId: panel.id })
      }, [panel.id, panel.isFloating, sessionId, tab.actions])
      const onRow = useCallback(entry => {
        if (entry.type === 'directory') navigate(entry.path, true)
        else openFile(entry.path)
      }, [navigate, openFile])
      const onScroll = useCallback(event => {
        storeView({ scrollTop: event.currentTarget.scrollTop })
      }, [storeView])

      const ready = listing.status === 'ready'
      const visible = useMemo(() => {
        if (!ready) return []
        return showHidden ? listing.entries : listing.entries.filter(entry => entry.hidden !== true)
      }, [listing, ready, showHidden])
      const selectedIndex = useMemo(
        () => (ready ? selectedIndexIn(visible, selectedPath) : -1),
        [ready, visible, selectedPath])
      const hiddenCount = ready ? listing.entries.filter(entry => entry.hidden === true).length : 0
      const parent = ready && typeof listing.parent === 'string' ? listing.parent : null
      const currentPath = ready ? listing.path : (typeof path === 'string' ? path : '')
      const hiddenLabel = showHidden ? t('browser.hideHidden') : t('browser.showHidden')
      const canGoBack = lastGoodPath !== undefined && lastGoodPath !== currentPath

      // After a listing commits: land on the highlighted row (or the first row),
      // restore the remembered scroll position once on remount, and move focus
      // only when the reader entered a folder or opened a reveal tab.
      useEffect(() => {
        if (listing.status !== 'ready') return
        const body = bodyRef.current
        if (body === null) return
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0)
        const pendingSelection = pendingSelect.current
        if (!scrollRestored.current) {
          scrollRestored.current = true
          body.scrollTop = pendingSelection !== undefined
            ? 0
            : remembered !== undefined && remembered.path === listing.path && typeof remembered.scrollTop === 'number'
              ? remembered.scrollTop
              : 0
        }
        // Entering a folder with a row unmounts the focused row; land on the
        // first row of the new level so keyboard navigation continues. The ref
        // is null when the new folder has no rows.
        if (pendingFocus.current) {
          pendingFocus.current = false
          const first = rowRefs.current[0]
          if (first != null) first.focus()
          return
        }
        if (pendingSelection !== undefined) {
          pendingSelect.current = undefined
          const row = rowRefs.current[selectedIndex]
          if (row != null) {
            row.scrollIntoView({ block: 'center' })
            row.focus()
          }
        }
      }, [listing, visible, selectedIndex, remembered])

      const focusRow = index => {
        const bounded = Math.max(0, Math.min(visible.length - 1, index))
        setActiveIndex(bounded)
        const row = rowRefs.current[bounded]
        if (row != null) row.focus()
      }
      const onRowKeyDown = (event, index) => {
        const targets = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: visible.length - 1 }
        if (!Object.hasOwn(targets, event.key)) return
        event.preventDefault()
        focusRow(targets[event.key])
      }

      let content
      if (listing.status === 'loading') {
        content = h('p', { className: 'dwfb-status', role: 'status' }, t('browser.loading'))
      } else if (listing.status === 'error') {
        content = h('div', { className: 'dwfb-error-box' },
          h('p', { className: 'dwfb-error-line', role: 'alert', 'data-dwfb-error': listing.code }, errorText(t, listing.code)),
          h('div', { className: 'dwfb-error-actions' },
            h('button', { type: 'button', className: 'dwfb-retry', onClick: refresh, 'data-dwfb-retry': true }, t('browser.retry')),
            canGoBack
              ? h('button', { type: 'button', className: 'dwfb-retry', onClick: goBack, 'data-dwfb-back': true }, t('browser.back'))
              : null,
            h('button', { type: 'button', className: 'dwfb-retry', onClick: goHome }, t('browser.goHome'))))
      } else if (visible.length === 0) {
        content = h('p', { className: 'dwfb-empty' }, hiddenCount > 0 && !showHidden ? t('browser.emptyWithHidden') : t('browser.empty'))
      } else {
        content = h('ul', { className: 'dwfb-list' }, visible.map((entry, index) => {
          const Icon = entryIcon(entry)
          const size = entry.type === 'file' ? formatSize(entry.size) : ''
          return h('li', { key: entry.path },
            h('button', {
              type: 'button',
              className: 'dwfb-row',
              ref: element => { rowRefs.current[index] = element },
              tabIndex: index === activeIndex ? 0 : -1,
              'data-dwfb-entry': entry.name,
              'data-dwfb-kind': entry.type,
              ...(entry.hidden === true ? { 'data-dwfb-hidden': 'true' } : {}),
              ...(index === selectedIndex ? { 'data-dwfb-selected': 'true', 'aria-current': 'true' } : {}),
              title: entry.path,
              onClick: () => { onRow(entry) },
              onFocus: () => { setActiveIndex(index) },
              onKeyDown: event => { onRowKeyDown(event, index) },
            },
            h('span', { className: 'dwfb-row-icon' }, h(Icon, { size: 16 })),
            h('span', { className: 'dwfb-row-name' }, entry.name),
            h('span', { className: 'dwfb-sr' }, entry.type === 'directory' ? t('browser.folder') : t('browser.file')),
            size === '' ? null : h('span', { className: 'dwfb-row-size' }, size)))
        }))
      }

      return h('div', { className: 'dwfb-page', 'data-web-file-browser-page': true },
        h('style', null, PAGE_CSS),
        h('div', { className: 'dwfb-header' },
          h('div', { className: 'dwfb-toolbar' },
            h(ToolButton, { label: t('browser.up'), disabled: parent === null, onClick: goUp }, h(IconUp, { size: 16 })),
            h(ToolButton, { label: t('browser.workspace'), disabled: cwd === undefined, onClick: goWorkspace }, h(IconFolder, { size: 16 })),
            h(ToolButton, { label: t('browser.home'), onClick: goHome }, h(IconHome, { size: 16 })),
            h(ToolButton, { label: t('browser.refresh'), onClick: refresh }, h(IconRefresh, { size: 16 })),
            h(ToolButton, { label: hiddenLabel, pressed: showHidden, onClick: () => { setShowHidden(value => !value) } }, h(IconEye, { size: 16 }))),
          h('form', { className: 'dwfb-pathform', onSubmit: goJump },
            h('input', {
              className: 'dwfb-path',
              type: 'text',
              value: jump,
              ref: inputRef,
              spellCheck: false,
              autoComplete: 'off',
              'aria-label': t('browser.pathLabel'),
              placeholder: t('browser.pathPlaceholder'),
              onChange: event => { setJump(event.target.value) },
              onFocus: event => { event.target.select() },
              'data-dwfb-path': true,
            }),
            h('button', { type: 'submit', className: 'dwfb-go' }, t('browser.go')))),
        h('div', {
          className: 'dwfb-body',
          ref: bodyRef,
          onScroll,
          'data-dwfb-current': currentPath,
        },
        h('p', { className: 'dwfb-sr', role: 'status', 'aria-live': 'polite' },
          ready ? t('browser.loaded', { count: visible.length }) : ''),
        ready && listing.truncated === true
          ? h('p', { className: 'dwfb-note', role: 'note' }, t('browser.truncated', {
            shown: listing.entries.length,
            total: typeof listing.total === 'number' ? listing.total : listing.entries.length,
          }))
          : null,
        content))
    }

    /**
     * Keep one failed render of the file-browser page from blanking the whole
     * tab: show the message and a page reload instead.
     */
    class FileBrowserErrorBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }

      static getDerivedStateFromError() {
        return { failed: true }
      }

      componentDidCatch(error) {
        console.error(`${TYPE_ID}: file browser view crashed`, error)
      }

      render() {
        if (!this.state.failed) return this.props.children
        const { t } = this.props
        return h('div', { className: 'dwfb-error-box', 'data-web-file-browser-crashed': true },
          h('style', null, PAGE_CSS),
          h('p', { className: 'dwfb-error-line', role: 'alert' }, t('error.boundary')),
          h('div', { className: 'dwfb-error-actions' },
            h('button', {
              type: 'button',
              className: 'dwfb-retry',
              onClick: () => { window.location.reload() },
            }, t('browser.reloadPage'))))
      }
    }

    function FileBrowserPage(props) {
      return h(FileBrowserErrorBoundary, { t: props.t }, h(FileBrowserBody, props))
    }

    // ---------------------------------------------------------------------
    // Plugin registration
    // ---------------------------------------------------------------------

    function isDesktopShell() {
      if (typeof window === 'undefined') return true
      if (window.dshDesktop !== undefined) return true
      return typeof window.location === 'object' && window.location !== null && window.location.protocol === 'dsh-app:'
    }

    function apply(ctx) {
      if (isDesktopShell()) return
      const t = ctx.locale.bind(NS)
      const revealInjected = () => ({
        revealInFileBrowser: (absolutePath, element) => {
          if (typeof absolutePath !== 'string' || absolutePath === '') return
          // Resolve the pane from the clicked preview control when possible so
          // the new browser tab opens beside that preview.
          const target = typeof ctx.sidebarRight.focusedTarget === 'function'
            ? ctx.sidebarRight.focusedTarget(element ?? null)
            : undefined
          ctx.sidebarRight.openTab(TYPE_KIND, {
            params: { path: parentDirectory(absolutePath), select: absolutePath },
            ...(target !== undefined && target.host === 'dock' ? { paneId: target.paneId } : {}),
          })
        },
      })
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), `${TYPE_ID}: locale`)
      ctx.effect(() => ctx.documentPreviews.register(mediaDefinition(AUDIO_ID, AUDIO_EXTENSIONS, () => t('viewer.audio'))), `${TYPE_ID}: audio renderer`)
      ctx.effect(() => ctx.documentPreviews.register(mediaDefinition(VIDEO_ID, VIDEO_EXTENSIONS, () => t('viewer.video'))), `${TYPE_ID}: video renderer`)
      ctx.effect(() => ctx.slots.inject('sidebar.right.tab.document', () => ctx.slots.register({
        name: 'sidebar.right.tab.document', key: AUDIO_ID, locale: NS,
      }, MediaBody)), `${TYPE_ID}: audio body`)
      ctx.effect(() => ctx.slots.inject('sidebar.right.tab.document', () => ctx.slots.register({
        name: 'sidebar.right.tab.document', key: VIDEO_ID, locale: NS,
      }, MediaBody)), `${TYPE_ID}: video body`)
      ctx.effect(() => ctx.slots.inject('sidebar.right.tab.document.actions', () => ctx.slots.register({
        name: 'sidebar.right.tab.document.actions', id: `${TYPE_ID}:show-in-file-browser`, order: 10,
        locale: NS, inject: revealInjected,
      }, RevealInFileBrowserAction)), `${TYPE_ID}: show in file browser action`)
      ctx.effect(() => ctx.slots.inject('sidebar.right.tab.document.actions', () => ctx.slots.register({
        name: 'sidebar.right.tab.document.actions', id: `${TYPE_ID}:open-in-browser`, order: 11, locale: NS,
      }, OpenInBrowserAction)), `${TYPE_ID}: open in browser action`)
      ctx.effect(() => ctx.slots.inject('sidebar.right.tab.document.unpreviewable', () => ctx.slots.register({
        name: 'sidebar.right.tab.document.unpreviewable', id: `${TYPE_ID}:show-in-file-browser`, order: 10,
        locale: NS, inject: revealInjected,
      }, RevealInFileBrowserEmptyAction)), `${TYPE_ID}: show in file browser empty action`)
      ctx.effect(() => ctx.slots.inject('sidebar.right.tab.document.unpreviewable', () => ctx.slots.register({
        name: 'sidebar.right.tab.document.unpreviewable', id: `${TYPE_ID}:open-in-browser`, order: 11, locale: NS,
      }, OpenInBrowserEmptyAction)), `${TYPE_ID}: open in browser empty action`)
      ctx.effect(() => ctx.sidebarRightTabs.register({
        id: TYPE_ID,
        kind: TYPE_KIND,
        multiple: true,
        priority: 'extension',
        title: () => t('type.label'),
        guide: [{
          id: 'new',
          order: 15,
          title: () => t('guide.title'),
          description: () => t('guide.description'),
          icon: BrowserGlyph,
        }],
      }), `${TYPE_ID}: file browser type`)
      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab', key: TYPE_ID, locale: NS,
      }, FileBrowserPage)), `${TYPE_ID}: file browser body`)
      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab.title', key: TYPE_ID, locale: NS,
      }, FileBrowserTitle)), `${TYPE_ID}: file browser title`)
    }

    return {
      inject: ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight', 'documentPreviews'],
      apply,
    }
  },
})
