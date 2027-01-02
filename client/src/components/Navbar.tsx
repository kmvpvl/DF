import { I18nContext, type I18nContextValue } from '../i18n/I18nContext';
import Proto, { IProtoProps, IProtoState } from '../proto';
import { getLocationStatus, getNextLocationOpening } from '@df/types/location';
import { formatLocationStatusTime } from '../utils/formatLocationStatusTime';
import type { IMLString } from '@df/types/mlstring';

interface NavbarProps extends IProtoProps {
  isToolPage: boolean;
  isStaffUser: boolean;
  isCourierUser?: boolean;
  isCourierPage?: boolean;
  basketCount: number;
  activeToolChapter: string;
  onUserClick: () => void;
  onBasketClick: () => void;
  onCustomerClick: () => void;
  onToolClick: () => void;
  onCourierClick?: () => void;
  onCourierChapterChange?: (chapter: string) => void;
  onHomeClick: () => void;
  onLocationClick: () => void;
  onToolChapterChange: (chapter: string) => void;
  onLanguageChanged: (newLang: string) => void;
  onPauseLocation?: (pausedUntil: Date | null) => Promise<void>;
  onResumeLocation?: () => Promise<void>;
}

interface NavbarState extends IProtoState {
  sidebarCollapsed: boolean;
  sidebarOpen: boolean;
  pauseMenuOpen: boolean;
  pauseMode: 'today' | 'nextOpen';
  pausedUntilLocal: string;
}

interface ToolChapterGroup {
  id: 'orders' | 'warehouse' | 'catalog' | 'operations';
  label: string;
  chapters: string[];
}

interface ToolChapterConfig {
  id: string;
  icon: string;
  group: ToolChapterGroup['id'];
}

const TOOL_SIDEBAR_COLLAPSED_KEY = 'dolceforte.staffSidebarCollapsed';
const COURIER_CHAPTER_CONFIG = [
  { id: 'Orders', icon: '🧾' },
  { id: 'Conversations', icon: '💬' },
];
const COURIER_AREA_LABEL: IMLString = {
  default: 'Courier Area',
  ts: { en: 'Courier Area', ru: 'Кабинет курьера', sr: 'Kurirski kabinet' },
};
const COURIER_LABEL: IMLString = {
  default: 'Courier',
  ts: { en: 'Courier', ru: 'Курьер', sr: 'Kurir' },
};

const TOOL_CHAPTER_CONFIG: ToolChapterConfig[] = [
  { id: 'Orders', icon: '🧾', group: 'orders' },
  { id: 'Production orders', icon: '🏭', group: 'orders' },
  { id: 'Reorder points', icon: '📉', group: 'orders' },
  { id: 'Procurement plan', icon: '🛒', group: 'orders' },
  { id: 'Sales', icon: '💳', group: 'orders' },
  { id: 'Movements', icon: '🔄', group: 'warehouse' },
  { id: 'Batches', icon: '🥣', group: 'warehouse' },
  { id: 'Samples', icon: '🧪', group: 'warehouse' },
  { id: 'Certificates', icon: '📄', group: 'warehouse' },
  { id: 'Products', icon: '🍰', group: 'catalog' },
  { id: 'Material', icon: '🧈', group: 'catalog' },
  { id: 'Cleaning', icon: '🧼', group: 'operations' },
  { id: 'Conversations', icon: '💬', group: 'operations' },
];

const TOOL_CHAPTER_GROUPS: ToolChapterGroup[] = [
  { id: 'orders', label: 'Orders', chapters: [] },
  { id: 'warehouse', label: 'Warehouse', chapters: [] },
  { id: 'catalog', label: 'Catalog', chapters: [] },
  { id: 'operations', label: 'Operations', chapters: [] },
];

const LANGUAGE_FLAGS: Record<string, string> = {
  en: '🇬🇧',
  ru: '🇷🇺',
  sr: '🇷🇸',
};

const LOCATION_TEXT: Record<string, IMLString> = {
  openUntil: {
    default: 'Open until',
    ts: { ru: 'Открыто до', sr: 'Отворено до', en: 'Open until' },
  },
  opensAt: {
    default: 'Opens at',
    ts: { ru: 'Откроется в', sr: 'Otvara se u', en: 'Opens at' },
  },
  open: { default: 'Open', ts: { ru: 'Открыто', sr: 'Otvoreno', en: 'Open' } },
  closedUntil: {
    default: 'Closed until',
    ts: { ru: 'Закрыто до', sr: 'Zatvoreno do', en: 'Closed until' },
  },
  pauseOrders: {
    default: 'Pause orders',
    ts: {
      ru: 'Поставить на паузу',
      sr: 'Pauziraj porudžbine',
      en: 'Pause orders',
    },
  },
  resumeOrders: {
    default: 'Resume order acceptance',
    ts: {
      ru: 'Возобновить приём заказов',
      sr: 'Nastavi prijem porudžbina',
      en: 'Resume order acceptance',
    },
  },
  untilToday: {
    default: 'Until today time',
    ts: {
      ru: 'До определённого времени сегодня',
      sr: 'Do određenog vremena danas',
      en: 'Until today time',
    },
  },
  untilOpening: {
    default: 'Until next opening',
    ts: {
      ru: 'До следующего открытия',
      sr: 'Do sledećeg otvaranja',
      en: 'Until next opening',
    },
  },
  pause: {
    default: 'Pause',
    ts: { ru: 'Поставить паузу', sr: 'Pauziraj', en: 'Pause' },
  },
  cancel: {
    default: 'Cancel',
    ts: { ru: 'Отмена', sr: 'Otkaži', en: 'Cancel' },
  },
};

class Navbar extends Proto<NavbarProps, NavbarState> {
  static contextType = I18nContext;
  declare context: I18nContextValue | null;
  state: NavbarState = {
    sidebarCollapsed:
      typeof window !== 'undefined'
        ? window.localStorage.getItem(TOOL_SIDEBAR_COLLAPSED_KEY) === 'true'
        : false,
    sidebarOpen: false,
    pauseMenuOpen: false,
    pauseMode: 'today',
    pausedUntilLocal: '',
  };

  componentDidUpdate(_previousProps: NavbarProps, previousState: NavbarState) {
    if (
      previousState.sidebarCollapsed !== this.state.sidebarCollapsed &&
      typeof window !== 'undefined'
    ) {
      window.localStorage.setItem(
        TOOL_SIDEBAR_COLLAPSED_KEY,
        String(this.state.sidebarCollapsed)
      );
    }
  }

  scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  private getCurrentLocation() {
    return this.props.companyInfo?.locations.find(
      (item) => item.id === this.props.currentLocation
    );
  }

  private formatStatusTime(
    date: Date | null,
    now: Date,
    timezone: string
  ): string {
    return formatLocationStatusTime(date, now, this.getLanguage(), timezone);
  }

  render() {
    const i18n = this.context;
    if (!i18n) {
      throw new Error('Navbar must be used within I18nProvider');
    }

    const { language, languages, setLanguage } = i18n;
    const {
      user,
      companyInfo,
      currentLocation,
      isToolPage,
      isCourierPage,
      isStaffUser,
      basketCount,
      activeToolChapter,
      onUserClick,
      onBasketClick,
      onToolClick,
      onHomeClick,
      onLocationClick,
      onToolChapterChange,
      onLanguageChanged,
    } = this.props;

    const sections = [
      { id: 'home', label: this.ML('Home').toString() },
      { id: 'products', label: this.ML('Products').toString() },
      { id: 'delivery', label: this.ML('Delivery').toString() },
      { id: 'contacts', label: this.ML('Contacts').toString() },
      //Impleme{ id: 'about', label: this.ML('About').toString() },
    ];

    const isPortalPage = isToolPage || isCourierPage;
    const sidebarId = isCourierPage ? 'courier-sidebar' : 'staff-sidebar';
    const navbarClassName = isCourierPage
      ? 'navbar navbar-tool navbar-courier'
      : isToolPage
        ? 'navbar navbar-tool'
        : 'navbar';
    const location = this.getCurrentLocation();
    const now = new Date();
    const locationStatus = location
      ? getLocationStatus(location, now, true)
      : null;
    const timezone = location?.timezone ?? 'Europe/Belgrade';
    const locationStatusLabel = isCourierPage
      ? null
      : locationStatus?.isOpen
        ? `${this.ML(LOCATION_TEXT.openUntil)} ${this.formatStatusTime(locationStatus.closesAt, now, timezone)}`
        : locationStatus
          ? `${this.ML(LOCATION_TEXT.opensAt)} ${this.formatStatusTime(locationStatus.opensAt, now, timezone)}`
          : null;

    return (
      <nav className={navbarClassName}>
        <div className="navbar-brand">
          <img
            className="navbar-brand-logo"
            src="/assets/brand/logos/logo.png"
            alt="DolceForte"
          />
          <span className="navbar-brand-text">DolceForte</span>
          {locationStatusLabel && (
            <span
              className={`location-status ${locationStatus?.isOpen ? 'open' : 'closed'}`}
            >
              {locationStatusLabel}
            </span>
          )}
        </div>

        {isPortalPage ? (
          <div className="navbar-tool-center" aria-live="polite">
            <button
              className="staff-menu-toggle"
              type="button"
              aria-expanded={this.state.sidebarOpen}
              aria-controls={sidebarId}
              onClick={() =>
                this.setState({ sidebarOpen: !this.state.sidebarOpen })
              }
            >
              <span aria-hidden="true">☰</span>
              <span>{this.ML('Menu').toString()}</span>
            </button>
            <span className="navbar-tool-badge">
              {this.ML(activeToolChapter).toString()}
            </span>
            {locationStatus && !isCourierPage && (
              <div className="staff-location-control">
                <span
                  className={`staff-location-status ${locationStatus.isOpen ? 'open' : 'closed'}`}
                >
                  {locationStatus.isOpen
                    ? this.ML(LOCATION_TEXT.open)
                    : `${this.ML(LOCATION_TEXT.closedUntil)} ${this.formatStatusTime(locationStatus.opensAt, now, timezone)}`}
                </span>
                {locationStatus.isOpen ? (
                  <button
                    type="button"
                    className="staff-location-pause"
                    onClick={() => this.setState({ pauseMenuOpen: true })}
                  >
                    {this.ML(LOCATION_TEXT.pauseOrders)}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="staff-location-resume"
                    onClick={() => void this.props.onResumeLocation?.()}
                  >
                    {this.ML(LOCATION_TEXT.resumeOrders)}
                  </button>
                )}
                {this.state.pauseMenuOpen && (
                  <div className="staff-pause-menu">
                    <select
                      value={this.state.pauseMode}
                      onChange={(event) =>
                        this.setState({
                          pauseMode: event.target.value as 'today' | 'nextOpen',
                        })
                      }
                    >
                      <option value="today">
                        {this.ML(LOCATION_TEXT.untilToday)}
                      </option>
                      <option value="nextOpen">
                        {this.ML(LOCATION_TEXT.untilOpening)}
                      </option>
                    </select>
                    {this.state.pauseMode === 'today' && (
                      <input
                        type="datetime-local"
                        value={this.state.pausedUntilLocal}
                        onChange={(event) =>
                          this.setState({
                            pausedUntilLocal: event.target.value,
                          })
                        }
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const location = this.props.companyInfo?.locations.find(
                          (item) => item.id === this.props.currentLocation
                        );
                        let pausedUntil: Date | null = null;
                        if (this.state.pauseMode === 'today') {
                          pausedUntil = this.state.pausedUntilLocal
                            ? new Date(this.state.pausedUntilLocal)
                            : null;
                        } else if (location) {
                          pausedUntil = getNextLocationOpening(
                            location,
                            new Date(),
                            false
                          );
                        }
                        void this.props.onPauseLocation?.(pausedUntil);
                        this.setState({ pauseMenuOpen: false });
                      }}
                    >
                      {this.ML(LOCATION_TEXT.pause)}
                    </button>
                    <button
                      type="button"
                      onClick={() => this.setState({ pauseMenuOpen: false })}
                    >
                      {this.ML(LOCATION_TEXT.cancel)}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <ul className="navbar-links">
            {sections.map(({ id, label }) => (
              <li key={id}>
                <button className="nav-link" onClick={() => this.scrollTo(id)}>
                  {label}
                </button>
              </li>
            ))}
            {user && !isToolPage && (
              <button className="nav-link" onClick={this.props.onCustomerClick}>
                {this.ML('Conversations').toString()}
              </button>
            )}
          </ul>
        )}

        {isPortalPage && (
          <>
            {this.state.sidebarOpen && (
              <button
                className="staff-sidebar-backdrop"
                type="button"
                aria-label={this.ML('Close menu').toString()}
                onClick={() => this.setState({ sidebarOpen: false })}
              />
            )}
            <aside
              id={sidebarId}
              className={`staff-sidebar${this.state.sidebarCollapsed ? ' collapsed' : ''}${this.state.sidebarOpen ? ' open' : ''}`}
              aria-label={
                isCourierPage
                  ? this.ML(COURIER_AREA_LABEL)
                  : this.ML('Staff navigation').toString()
              }
            >
              <div className="staff-sidebar-header">
                <span className="staff-sidebar-title">
                  {isCourierPage
                    ? this.ML(COURIER_AREA_LABEL)
                    : this.ML('Staff Area').toString()}
                </span>
                <button
                  className="staff-sidebar-collapse"
                  type="button"
                  aria-label={
                    this.state.sidebarCollapsed
                      ? this.ML('Expand menu').toString()
                      : this.ML('Collapse menu').toString()
                  }
                  onClick={() =>
                    this.setState({
                      sidebarCollapsed: !this.state.sidebarCollapsed,
                      sidebarOpen: false,
                    })
                  }
                >
                  <span aria-hidden="true">
                    {this.state.sidebarCollapsed ? '›' : '‹'}
                  </span>
                </button>
              </div>
              <nav className="staff-sidebar-content">
                {isCourierPage ? (
                  <section className="staff-sidebar-group">
                    <ul>
                      {COURIER_CHAPTER_CONFIG.map((chapter) => (
                        <li key={chapter.id}>
                          <button
                            className={`staff-sidebar-link${activeToolChapter === chapter.id ? ' active' : ''}`}
                            type="button"
                            title={
                              this.state.sidebarCollapsed
                                ? this.ML(chapter.id).toString()
                                : undefined
                            }
                            aria-current={
                              activeToolChapter === chapter.id
                                ? 'page'
                                : undefined
                            }
                            onClick={() => {
                              this.props.onCourierChapterChange?.(chapter.id);
                              this.setState({ sidebarOpen: false });
                            }}
                          >
                            <span
                              className="staff-sidebar-icon"
                              aria-hidden="true"
                            >
                              {chapter.icon}
                            </span>
                            <span className="staff-sidebar-label">
                              {this.ML(chapter.id).toString()}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : (
                  TOOL_CHAPTER_GROUPS.map((group) => {
                    const chapters = TOOL_CHAPTER_CONFIG.filter(
                      (chapter) => chapter.group === group.id
                    );
                    return (
                      <section className="staff-sidebar-group" key={group.id}>
                        <h2 className="staff-sidebar-group-title">
                          {this.ML(group.label).toString()}
                        </h2>
                        <ul>
                          {chapters.map((chapter) => (
                            <li key={chapter.id}>
                              <button
                                className={`staff-sidebar-link${activeToolChapter === chapter.id ? ' active' : ''}`}
                                type="button"
                                title={
                                  this.state.sidebarCollapsed
                                    ? this.ML(chapter.id).toString()
                                    : undefined
                                }
                                aria-current={
                                  activeToolChapter === chapter.id
                                    ? 'page'
                                    : undefined
                                }
                                onClick={() => {
                                  onToolChapterChange(chapter.id);
                                  this.setState({ sidebarOpen: false });
                                }}
                              >
                                <span
                                  className="staff-sidebar-icon"
                                  aria-hidden="true"
                                >
                                  {chapter.icon}
                                </span>
                                <span className="staff-sidebar-label">
                                  {this.ML(chapter.id).toString()}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    );
                  })
                )}
              </nav>
            </aside>
          </>
        )}

        <div className="navbar-right">
          {!isCourierPage &&
          companyInfo &&
          companyInfo?.locations.length > 1 ? (
            <button
              className="location-btn"
              type="button"
              aria-label={`${this.ML('Change location').toString()}: ${companyInfo.locations.find((location) => location.id === currentLocation)?.name ?? this.ML('Select location').toString()}`}
              title={this.ML('Change location').toString()}
              onClick={onLocationClick}
            >
              <span aria-hidden="true">📍</span>
              <span className="location-btn-name">
                {companyInfo.locations.find(
                  (location) => location.id === currentLocation
                )?.name ?? this.ML('Select location').toString()}
              </span>
            </button>
          ) : null}
          {!isPortalPage && (
            <button
              className="basket-btn"
              aria-label={this.ML('Basket').toString()}
              onClick={onBasketClick}
            >
              🛒
              {basketCount > 0 && (
                <span className="basket-badge">{basketCount}</span>
              )}
            </button>
          )}
          <label className="language-select-wrap">
            <span className="language-label">
              {this.ML('Language').toString()}:
            </span>
            <select
              className="language-select"
              name="language-select"
              autoComplete="off"
              value={language}
              onChange={(e) => {
                onLanguageChanged(e.target.value);
                return setLanguage(e.target.value);
              }}
              aria-label={this.ML('Language').toString()}
            >
              {languages.map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_FLAGS[code] ?? '🌐'}
                </option>
              ))}
            </select>
          </label>
          {isPortalPage ? (
            <button
              className="nav-link nav-link-accent nav-home-btn"
              onClick={onHomeClick}
            >
              {this.ML('Home').toString()}
            </button>
          ) : (
            <>
              {!isCourierPage && isStaffUser && (
                <button className="nav-link" onClick={onToolClick}>
                  {this.ML('Tool').toString()}
                </button>
              )}
              {this.props.isCourierUser && (
                <button
                  className="nav-link"
                  onClick={this.props.onCourierClick}
                >
                  {this.ML(COURIER_LABEL)}
                </button>
              )}
            </>
          )}
          {!isCourierPage && isStaffUser && (
            <button
              className="nav-link"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
          )}
          {!isCourierPage && user && (
            <button className="nav-user-button" onClick={onUserClick}>
              <span className="nav-user">
                {this.ML('Hi').toString()}, {user.name}
              </span>
            </button>
          )}
        </div>
      </nav>
    );
  }
}

export default Navbar;
