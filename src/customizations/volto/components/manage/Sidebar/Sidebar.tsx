import React, { useState, useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useCookies } from 'react-cookie';
import { defineMessages, useIntl } from 'react-intl';
import cx from 'classnames';
import BodyClass from '@plone/volto/helpers/BodyClass/BodyClass';
import { getCookieOptions } from '@plone/volto/helpers/Cookies/cookies';
import Icon from '@plone/volto/components/theme/Icon/Icon';
import forbiddenSVG from '@plone/volto/icons/forbidden.svg';
import { setSidebarTab } from '@plone/volto/actions/sidebar/sidebar';
import expandSVG from '@plone/volto/icons/left-key.svg';
import collapseSVG from '@plone/volto/icons/right-key.svg';

const messages = defineMessages({
  document: {
    id: 'Document',
    defaultMessage: 'Document',
  },
  block: {
    id: 'Block',
    defaultMessage: 'Block',
  },
  row: {
    id: 'Row',
    defaultMessage: 'Row',
  },
  settings: {
    id: 'Settings',
    defaultMessage: 'Settings',
  },
  shrinkSidebar: {
    id: 'Shrink sidebar',
    defaultMessage: 'Shrink sidebar',
  },
  expandSidebar: {
    id: 'Expand sidebar',
    defaultMessage: 'Expand sidebar',
  },
  order: {
    id: 'Order',
    defaultMessage: 'Order',
  },
});

interface SidebarProps {
  content?: {
    review_state?: string;
  };
  documentTab?: boolean;
  blockTab?: boolean;
  rowTab?: boolean;
  settingsTab?: boolean;
  orderTab?: boolean;
}

interface SidebarPane {
  key: string;
  id: string;
  label: string;
  itemClassName?: string;
  showForbidden?: boolean;
}

const Sidebar: React.FC<SidebarProps> = (props) => {
  const dispatch = useDispatch();
  const intl = useIntl();
  const [cookies, setCookie] = useCookies(['sidebar_expanded']);
  const {
    content,
    documentTab = true,
    blockTab = true,
    rowTab = true,
    settingsTab = false,
    orderTab = false,
  } = props;
  const [expanded, setExpanded] = useState(
    cookies?.sidebar_expanded !== 'false' &&
      cookies?.sidebar_expanded !== false,
  );
  const [size] = useState(0);
  const [showFull, setShowFull] = useState(true);

  const tab = useSelector((state: any) => state.sidebar.tab);
  const toolbarExpanded = useSelector((state: any) => state.toolbar.expanded);
  const type = useSelector((state: any) => state.schema?.schema?.title);

  const resetFullSizeSidebar = useCallback(() => {
    if (!expanded) {
      const currentResizer = document.querySelector('#sidebar');
      const sidebarContainer =
        currentResizer?.getElementsByClassName('sidebar-container')[0];
      if (sidebarContainer) {
        sidebarContainer.classList.remove('full-size');
        sidebarContainer.classList.remove('no-toolbar');
      }
      setShowFull(true);
    }
  }, [expanded]);

  const onToggleExpanded = () => {
    setCookie('sidebar_expanded', !expanded, getCookieOptions());
    setExpanded(!expanded);
    resetFullSizeSidebar();
  };

  const onToggleFullSize = useCallback(() => {
    const currentResizer = document.querySelector('#sidebar');
    const sidebarContainer =
      currentResizer?.getElementsByClassName('sidebar-container')[0];

    if (sidebarContainer) {
      if (showFull) {
        sidebarContainer.classList.add('full-size');
        if (!toolbarExpanded) {
          sidebarContainer.classList.add('no-toolbar');
        } else {
          sidebarContainer.classList.remove('no-toolbar');
        }
      } else {
        sidebarContainer.classList.remove('full-size');
        sidebarContainer.classList.remove('no-toolbar');
      }
    }
    setShowFull(!showFull);
  }, [showFull, toolbarExpanded]);

  const onTabChange = (
    event: React.MouseEvent<HTMLButtonElement>,
    activeIndex: number,
  ) => {
    event.nativeEvent.stopImmediatePropagation();
    dispatch(setSidebarTab(activeIndex));
  };

  const panes: SidebarPane[] = [
    documentTab
      ? {
          key: 'documentTab',
          id: 'sidebar-metadata',
          label: type || intl.formatMessage(messages.document),
        }
      : null,
    blockTab
      ? {
          key: 'blockTab',
          id: 'sidebar-properties',
          label: intl.formatMessage(messages.block),
          showForbidden: true,
        }
      : null,
    rowTab
      ? {
          key: 'rowTab',
          id: 'sidebar-row',
          label: intl.formatMessage(messages.row),
          showForbidden: true,
        }
      : null,
    orderTab
      ? {
          key: 'orderTab',
          id: 'sidebar-order',
          label: intl.formatMessage(messages.order),
          itemClassName: 'item-order',
          showForbidden: true,
        }
      : null,
    settingsTab
      ? {
          key: 'settingsTab',
          id: 'sidebar-settings',
          label: intl.formatMessage(messages.settings),
          showForbidden: true,
        }
      : null,
  ].filter((pane): pane is SidebarPane => pane !== null);

  const activeTab =
    typeof tab === 'number' && tab >= 0 && tab < panes.length ? tab : 0;

  return (
    <>
      <BodyClass
        className={expanded ? 'has-sidebar' : 'has-sidebar-collapsed'}
      />
      <div
        className={cx('sidebar-container', { collapsed: !expanded })}
        style={size > 0 ? { width: size } : undefined}
      >
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={
            expanded
              ? intl.formatMessage(messages.shrinkSidebar)
              : intl.formatMessage(messages.expandSidebar)
          }
          className={
            content && content.review_state
              ? `${content.review_state} trigger`
              : 'trigger'
          }
          onClick={onToggleExpanded}
        />
        <button
          type="button"
          className="ui button full-size-sidenav-btn"
          onClick={onToggleFullSize}
          aria-label="full-screen-sidenav"
        >
          <Icon
            className="full-size-icon"
            name={showFull ? expandSVG : collapseSVG}
          />
        </button>
        <div className="tabs-wrapper">
          <div
            role="tablist"
            className="ui secondary pointing attached tabular formtabs menu"
          >
            {panes.map((pane, idx) => (
              <button
                key={pane.key}
                type="button"
                role="tab"
                aria-selected={idx === activeTab}
                aria-controls={pane.id}
                className={cx('ui button item', pane.itemClassName, {
                  active: idx === activeTab,
                })}
                onClick={(e) => onTabChange(e, idx)}
              >
                {pane.label}
              </button>
            ))}
          </div>
          {panes.map((pane, idx) => (
            <div
              key={pane.key}
              role="tabpanel"
              id={pane.id}
              className={cx('ui bottom attached segment tab tab-wrapper', {
                active: idx === activeTab,
              })}
            >
              {pane.showForbidden && (
                <Icon
                  className="tab-forbidden"
                  name={forbiddenSVG}
                  size="48px"
                />
              )}
            </div>
          ))}
        </div>
        {/* Hidden portal target for Volto's BlocksForm createPortal so it never throws target container missing error when orderTab is hidden */}
        {!orderTab && <div id="sidebar-order" style={{ display: 'none' }} />}
      </div>
      <div className={expanded ? 'pusher expanded' : 'pusher'} />
    </>
  );
};

export default Sidebar;
