import type { ActionType, CategoryBehavior } from '../core/types';
import type { ClientChannel } from '../core/client-mark';
import type { RefusalKind, Wait } from '../mesh/refusal';

/**
 * Every text the extension shows, in one language. A new language is a new file that fulfils this
 * type (the compiler names what is missing) plus one line in `index.ts`.
 */
export interface MessageCatalog {
  /** Texts the extension's own pages share. */
  common: {
    appName: string;
    tagline: string;
    cancel: string;
    copy: string;
    copied: string;
    remove: string;
    show: string;
    hide: string;
    saved: string;
    failed: string;
    close: string;
    /** What the anchor nodes of the network announce. */
    announcement: {
      from: (anchorName: string) => string;
      details: string;
      dismiss: string;
      levels: Record<'info' | 'maintenance' | 'critical', string>;
    };
    /** A newer version, told by itself (popup, settings, the script's panel in the player). */
    update: {
      there: (version: string) => string;
      yours: (version: string) => string;
      /** Leads to the steps. */
      how: string;
      /** Opens the new script. */
      do: string;
      hide: string;
    };
    /** How a site is called in this language; a site that is missing here shows its own name. */
    siteNames: Record<string, string>;
  };
  /** A length of time in words: `seconds(42)`, `minutes(3, 20)`, `hours(2, 14)`. */
  duration: {
    seconds: (s: number) => string;
    minutes: (m: number, s: number) => string;
    hours: (h: number, m: number) => string;
  };
  popup: {
    masterSwitch: string;
    paused: string;
    pausedHint: string;
    thisVideo: string;
    segmentCount: (n: number) => string;
    autoSkips: (time: string) => string;
    wholeVideo: (category: string) => string;
    noSegments: string;
    noSegmentsHint: string;
    noVideoTitle: string;
    noVideoHint: string;
    siteOff: (site: string) => string;
    openPanel: string;
    mark: string;
    markFinish: string;
    reload: string;
    keepCreator: string;
    /** The same in full, for the tooltip and for screen readers. */
    keepCreatorLong: string;
    statSkips: string;
    statSaved: string;
    netReady: (n: number) => string;
    netDown: string;
    netNone: string;
    /** Next to the network's state when another network than the main one is in use. */
    networkIs: (name: string) => string;
    netNeedsAccess: string;
    settings: string;
    /** What the identity in use has done for others in the network in use. */
    work: {
      title: string;
      segments: string;
      skips: string;
      saved: string;
      /** The time saved in the one unit that suits it: the word that follows the number. */
      units: Record<'minutes' | 'hours' | 'days' | 'years', (n: string) => string>;
      /** How long ago a node said so, in minutes. */
      updated: (minutes: number) => string;
      asking: string;
      /** Whether there are figures from before to go on showing. */
      failed: (known: boolean) => string;
      refresh: string;
      none: string;
      retired: (net: string) => string;
      /** One line beside the name: the time saved, or the segments while they have saved none. */
      lineSaved: (time: string) => string;
      lineSegments: (n: string) => string;
    };
  };
  options: {
    title: string;
    nav: {
      general: string;
      categories: string;
      shortcuts: string;
      creators: string;
      network: string;
      identity: string;
      privacy: string;
      backup: string;
      about: string;
    };
    general: {
      working: string;
      workingHint: string;
      paused: string;
      languageLabel: string;
      playerHint: string;
      enable: string;
      enableHint: string;
      language: string;
      languageAuto: string;
      playerTitle: string;
      showProgress: string;
      showProgressHint: string;
      showFullLabels: string;
      showFullLabelsHint: string;
      showCoverLabels: string;
      showCoverLabelsHint: string;
      showButtons: string;
      showButtonsHint: string;
      showNotice: string;
      showNoticeHint: string;
      noticeDuration: string;
      minDuration: string;
      minDurationHint: string;
      seconds: string;
      sitesTitle: string;
    };
    categories: {
      intro: string;
      groups: { segments: string; marks: string; whole: string };
      onlyOn: (site: string) => string;
      changeColor: string;
      resetColor: string;
    };
    shortcuts: {
      intro: string;
      recording: string;
      unset: string;
      clear: string;
      labels: {
        skipOrPoi: string;
        undoSkip: string;
        toggleMark: string;
        togglePanel: string;
        stepFrameBack: string;
        stepFrameForward: string;
      };
    };
    creators: {
      intro: string;
      empty: string;
    };
    network: {
      intro: string;
      recheck: string;
      checking: string;
      stateOk: string;
      stateIdle: string;
      stateFail: string;
      stateNotUsed: string;
      stateNeedsAccess: string;
      roleAnchor: string;
      roleCommunity: string;
      roleOwn: string;
      version: (v: string) => string;
      /** How long the node itself takes for a lookup, and how much of that is waiting in line. */
      work: (ms: string) => string;
      workQueue: (ms: string, queue: string) => string;
      workHint: string;
      pin: string;
      unpin: string;
      pinned: string;
      grant: string;
      grantHint: string;
      community: string;
      communityHint: string;
      addTitle: string;
      addPlaceholder: string;
      addHint: string;
      add: string;
      empty: string;
      advanced: string;
      networkName: string;
      networkId: string;
      rulesVersion: string;
      compare: string;
      compareBtn: string;
      compareHint: string;
      comparing: string;
      compareOk: (n: number) => string;
      compareNeedMore: string;
      compareMismatch: string;
      /** The networks the user can switch between (`core/networks.ts`). */
      networksTitle: string;
      mainName: string;
      builtIn: string;
      inUse: string;
      switchTo: string;
      removeTitle: string;
      removeText: (name: string) => string;
      joinTitle: string;
      joinHint: string;
      joinPlaceholder: string;
      look: string;
      looking: string;
      lookTitle: string;
      lookTitleMain: string;
      lookTitleActive: string;
      lookTitleKnown: (name: string) => string;
      fNetworkId: string;
      fNode: string;
      fAnchors: string;
      anchorsCount: (n: number) => string;
      fRules: string;
      fSites: string;
      fName: string;
      warnNotEstablished: string;
      warnRulesUnsupported: string;
      warnNoAnchors: string;
      joinNote: string;
      joinBtn: string;
      switchBtn: string;
      joined: (name: string) => string;
      nodesOf: (name: string) => string;
      nodesOfMain: string;
      /** The state of the network as the page's headline, and what the picture beside it shows. */
      ready: string;
      readyHint: (net: string, n: number) => string;
      downHint: string;
      networksHint: string;
      nodesHint: string;
      moreNodes: string;
    };
    /** The made-up video that shows what the settings do (`ui/sample-video.ts`). */
    preview: {
      video: string;
      chapters: string[];
      autoSkips: (minutes: number) => string;
      means: Record<'manual_skip' | 'mute' | 'show_only', string>;
      /** The word that follows a number of segments. */
      pieces: (n: number) => string;
      play: string;
      pause: string;
      undo: string;
      skipped: (name: string) => string;
      skip: (name: string) => string;
      muted: (name: string) => string;
      jump: (name: string) => string;
    };
    identity: {
      intro: string;
      cardTitle: string;
      cardHint: string;
      name: string;
      nameHint: string;
      nameDefault: string;
      nameSave: string;
      nameSaving: string;
      statSegments: string;
      statViews: string;
      statSaved: string;
      userId: string;
      userIdHint: string;
      backupTitle: string;
      backupHint: string;
      /** The keys of all identities as one file (`core/key-bundle.ts`). */
      exportAll: string;
      exportAllHint: (count: number) => string;
      exportBtn: string;
      secret: string;
      secretHint: string;
      importFile: string;
      /** What "import key file" takes: one key, or a bundle of all. */
      importFileHint: string;
      importFileBtn: string;
      importPastePlaceholder: string;
      importApply: string;
      importDone: string;
      /** The bundle of all keys: its text, and what importing it did. */
      bundle: {
        title: string;
        exportedAt: (when: string) => string;
        howTo: string;
        warning: string;
        inUse: string;
        nothing: string;
        imported: (added: number, there: number, left: number) => string;
      };
      /** The list of identities this browser holds. */
      list: {
        title: string;
        hint: string;
        count: (count: number, max: number) => string;
        current: string;
        retired: string;
        switchTo: string;
        switched: string;
        downloadKey: string;
        remove: string;
        removed: string;
        newBtn: string;
        newDone: string;
        full: string;
        /** The other networks an entry was retired in, as sentences name them. */
        retiredElsewhere: (names: string[]) => string;
        importRetired: (net: string) => string;
      };
      /** The question before an identity is taken out of the list (its key goes with it). */
      remove: {
        title: string;
        lose: string;
        stays: string;
        backupAndRemove: string;
        withoutBackup: string;
      };
      /** Switching the key off for the whole network. */
      off: {
        section: string;
        /**
         * `net`: the network in use, as a sentence names it (`mainNet` / `named`). Retiring is a
         * matter of that network only: in the others the identity goes on as before.
         */
        row: (net: string) => string;
        /** `others`: how many more networks the user joined. */
        rowHint: (net: string, others: number) => string;
        button: string;
        title: (net: string) => string;
        what: (net: string) => string;
        effects: string[];
        /** The other networks the user joined, as sentences name them. */
        elsewhere: (net: string, names: string[]) => string;
        noWayBack: (net: string) => string;
        keeps: string;
        then: string;
        thenNew: string;
        agree: string;
        go: string;
        going: string;
        done: string;
        /**
         * Shown when the identity in use was retired in the network in use (from another browser, or
         * the user came back to this network with it).
         */
        isOff: (net: string) => string;
        /** How a sentence names a network: the main one, and another one by its name. */
        mainNet: string;
        named: (name: string) => string;
      };
      algorithm: string;
      algorithmValue: string;
      avatar: string;
      avatarHint: string;
      avatarDraw: string;
      avatarChange: string;
      avatarRemove: string;
      avatarRemoveConfirm: string;
      bio: string;
      bioHint: string;
      bioPlaceholder: string;
      bioSave: string;
      bioLeft: (count: number) => string;
      hiddenByAnchors: string;
      /** The drawing board for the picture. */
      editor: {
        title: string;
        pen: string;
        fill: string;
        pick: string;
        undo: string;
        clear: string;
        grid: string;
        colours: string;
        changeColour: string;
        fromPicture: string;
        zoom: string;
        moveAcross: string;
        moveDown: string;
        badFile: string;
        preview: string;
        roundHint: string;
        qrHint: string;
        code: string;
        codeHint: string;
        codeApply: string;
        codeBad: string;
        save: string;
        saving: string;
      };
    };
    privacy: {
      lead: string;
      /** What a lookup gives away, shown with a made-up video: its number, the hash of it, the start. */
      video: string;
      hash: string;
      sent: string;
      many: string;
      another: string;
      factsTitle: string;
      requestsTitle: string;
      facts: string[];
      reportSkips: string;
      reportSkipsHint: string;
      technical: string;
      technicalHint: string;
      markNote: string;
      policy: string;
    };
    backup: {
      lead: string;
      exportSettings: string;
      exportSettingsHint: string;
      exportBtn: string;
      importSettings: string;
      importSettingsHint: string;
      importBtn: string;
      reset: string;
      resetHint: string;
      resetBtn: string;
      resetConfirm: string;
      invalidFile: string;
    };
    about: {
      thisCopy: string;
      links: string;
      version: string;
      /** Where this copy came from, next to the version. */
      channels: Record<ClientChannel, string>;
      network: string;
      homepage: string;
      source: string;
      server: string;
      license: string;
      /** Telling the developer about a fault of the extension. */
      feedback: string;
      feedbackHint: string;
      issue: string;
      issueHint: string;
      mail: string;
      diagnostics: string;
      diagnosticsHint: string;
      copy: string;
      copied: string;
      copyFailed: string;
      showDiagnostics: string;
      hideDiagnostics: string;
      /** Bans and limits are not the developer's: whom to ask instead. */
      appeal: string;
      appealTo: string;
      appealHint: string;
      openGovernance: string;
      /** Who brings this copy up to date, and how (`core/update.ts`). */
      update: {
        title: string;
        byShop: (shop: string) => string;
        byShopHint: string;
        byOther: string;
        userHint: string;
        firefoxHint: string;
        devHint: string;
        look: string;
        looking: string;
        there: (version: string) => string;
        yours: (version: string) => string;
        newest: string;
        unknown: string;
        checked: (minutes: number) => string;
        neverChecked: string;
        updatedFrom: (version: string) => string;
        failed: string;
        failedHint: string;
        auto: string;
        autoHint: string;
        download: string;
        get: (version: string) => string;
        fromGitHub: string;
        unpack: string;
        unpackHint: string;
        restart: string;
        restartHint: string;
        restartNow: string;
        inPlace: (version: string) => string;
        notInPlace: (version: string) => string;
        updateTo: (version: string) => string;
        scriptHint: (manager: string) => string;
        scriptManager: string;
        firefoxWait: string;
        firefoxWaitHint: string;
        installPage: string;
      };
    };
  };
  /** What the background worker answers when something cannot be done. */
  errors: {
    noNode: string;
    invalidNodeUrl: string;
    invalidSeed: string;
    batchSize: string;
    voteLimit: string;
    newerName: (name: string) => string;
    bioTooLong: string;
    bioBadCharacters: string;
    badAvatar: string;
    notTaken: string;
    identityOff: string;
    notSwitchedOff: string;
    listFull: string;
    identityRetired: string;
    cannotRemoveActive: string;
    networkChanged: string;
    networkListFull: string;
    unknownNetwork: string;
    cannotRemoveNetwork: string;
    networkNeedsAccess: string;
    networkUnreachable: string;
    notANode: string;
    /** Every node in reach asks for far more proof-of-work than usual. */
    powTooHigh: string;
    /** A wait, as it is put into the sentences of `refused`: "5 minutes", "3 hours". */
    wait: (wait: Wait) => string;
    /** A node's "no" this extension knows the reason of (`mesh/refusal.ts`). */
    refused: Record<RefusalKind, (wait: string) => string>;
  };

  // ---- Inside the player ----
  /** Everything shown inside the video player. */
  player: {
    skipped: (category: string) => string;
    unskipped: (category: string) => string;
    offerSkip: (category: string) => string;
    muted: (category: string) => string;
    undo: string;
    skipAgain: string;
    skip: string;
    unmute: string;
    close: string;
    seconds: (count: string) => string;
    voteUp: string;
    voteDown: string;
    votedUp: string;
    votedDown: string;
    changeCategory: string;
    applyCategory: string;
    voteSent: string;
    voteUndone: string;
    voteFailed: string;
    wholeVideo: (category: string) => string;
    hideLabel: string;
    jumpToHighlight: string;
    marking: string;
    finishMark: string;
    cancel: string;
    tipMarkStart: string;
    tipMarkEnd: string;
    tipPanel: string;
    tipHighlight: string;
    /** Appended to a tooltip when the action has a shortcut. */
    shortcut: (key: string) => string;
    netDurationTip: (saved: string) => string;
    fromNode: (name: string) => string;
    netSummary: (net: string, saved: string) => string;
    creatorKept: string;
    tabSegments: string;
    tabSubmit: string;
    noSegments: string;
    noSegmentsHint: string;
    seekTo: string;
    votes: (count: number) => string;
    locked: string;
    previewSkip: string;
    previewMute: string;
    hiddenCount: (count: number) => string;
    restore: string;
    quickHighlight: string;
    quickWholeSponsor: string;
    quickWholeAi: string;
    kind: string;
    category: string;
    lockedCategory: string;
    lockedCategoryBecause: (reason: string) => string;
    position: string;
    fpsAuto: (fps: number, detected: boolean) => string;
    fps: (fps: number) => string;
    oneFrame: (length: string) => string;
    start: string;
    end: string;
    setToNow: string;
    frameBack: string;
    frameForward: string;
    frameTip: string;
    goThere: string;
    note: string;
    notePlaceholder: string;
    chapterTitle: string;
    chapterTitlePlaceholder: string;
    overlap: string;
    overlapCommunity: string;
    overlapDraft: string;
    gateNeedRange: string;
    gatePending: string;
    gateRunning: string;
    gateDone: string;
    previewFirst: string;
    previewing: string;
    previewingMute: string;
    previewDone: string;
    addToList: string;
    edit: string;
    remove: string;
    listTitle: (count: number) => string;
    submit: (count: number) => string;
    submitting: string;
    submitted: (count: number) => string;
    submitFailed: string;
    nothingToSubmit: string;
  };
  /**
   * `short`: a word of a few letters for where the name does not fit (a line of a text-only
   * list). Only the categories that can label a whole video have one.
   */
  categories: Record<string, { name: string; desc: string; short?: string }>;
  behaviors: Record<CategoryBehavior, string>;
  actions: Record<ActionType, string>;
  validationErrors: Record<string, string>;
}
