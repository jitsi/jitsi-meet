/* eslint-disable react/no-multi-comp */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import AutoSizer from 'react-virtualized-auto-sizer';
import { FixedSizeList, ListChildComponentProps } from 'react-window';
import { makeStyles } from 'tss-react/mui';

import { IReduxState } from '../../../app/types';
import Icon from '../../../base/icons/components/Icon';
import { IconArrowDown, IconArrowUp } from '../../../base/icons/svg';
import { onActivationKey } from '../../../base/ui/functions.web';
import { normalizeAccents } from '../../../base/util/strings.web';
import { subscribeVisitorsList } from '../../../visitors/actions';
import {
    getVisitorsCount,
    getVisitorsList,
    isVisitorsListEnabled,
    isVisitorsListSubscribed,
    shouldDisplayCurrentVisitorsList
} from '../../../visitors/functions';
import { IVisitorListParticipant } from '../../../visitors/types';
import { ACTION_TRIGGER, MEDIA_STATE } from '../../constants';

import ParticipantItem from './ParticipantItem';

/**
 * ListItem height is 56px including padding so the item size
 * for virtualization needs to match it exactly to avoid clipping.
 */
const ITEM_SIZE = 56;

const LIST_STYLE = {
    overflowX: 'hidden' as const,
    overflowY: 'auto' as const
};

/**
 * The data the list passes to each row.
 */
interface IRowData {

    /**
     * The name shown for a visitor without a name.
     */
    defaultName: string;

    /**
     * The visitors shown in the list.
     */
    visitors: IVisitorListParticipant[];
}

/**
 * A row of the visitors list. It is defined once, outside {@code CurrentVisitorsList}, so the list keeps its rows
 * mounted when the component renders again, and it is memoized so a row only renders when its own data changes.
 */
const VisitorRow = React.memo(({ data, index, style }: ListChildComponentProps<IRowData>) => {
    const visitor = data.visitors[index];

    return (
        <div style = { style }>
            <ParticipantItem
                actionsTrigger = { ACTION_TRIGGER.HOVER }
                audioMediaState = { MEDIA_STATE.NONE }
                displayName = { visitor.name || data.defaultName }
                participantID = { visitor.id }
                videoMediaState = { MEDIA_STATE.NONE } />
        </div>
    );
});

VisitorRow.displayName = 'VisitorRow';

/**
 * Returns the key of a row: the visitor's id, so a row stays with its visitor when the list changes.
 *
 * @param {number} index - The index of the row.
 * @param {IRowData} data - The list data.
 * @returns {string}
 */
const getVisitorKey = (index: number, data: IRowData) => data.visitors[index].id;

/**
 * Props for the {@code CurrentVisitorsList} component.
 */
interface IProps {
    searchString: string;
}

const useStyles = makeStyles()(theme => {
    return {
        container: {
            marginTop: theme.spacing(3),
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
            minHeight: 0,
            flexGrow: 1
        },
        heading: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            cursor: 'pointer',
            padding: `${theme.spacing(1)} 0`,
            ...theme.typography.bodyShortBold,
            color: theme.palette.participantSectionText,
            flexShrink: 0
        },
        arrowContainer: {
            backgroundColor: theme.palette.visitorsArrowBackground,
            width: '24px',
            height: '24px',
            borderRadius: '6px',
            marginLeft: theme.spacing(2),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: 'none'
        },
        listContainer: {
            flex: 1,
            minHeight: '200px',
            maxHeight: '100%'
        }
    };
});

/**
 * Renders the visitors list inside the participants pane.
 *
 * @param {IProps} props - Component props.
 * @returns {React$Element<any>} The component.
 */
export default function CurrentVisitorsList({ searchString }: IProps) {
    const visitorsCount = useSelector(getVisitorsCount);
    const visitors = useSelector(getVisitorsList);
    const featureEnabled = useSelector(isVisitorsListEnabled);
    const shouldDisplayList = useSelector(shouldDisplayCurrentVisitorsList);
    const { defaultRemoteDisplayName } = useSelector((state: IReduxState) => state['features/base/config']);
    const { t } = useTranslation();
    const { classes } = useStyles();
    const dispatch = useDispatch();
    const [ collapsed, setCollapsed ] = useState(true);
    const isSubscribed = useSelector(isVisitorsListSubscribed);

    const toggleCollapsed = useCallback(() => {
        setCollapsed(c => {
            const newCollapsed = !c;

            if (featureEnabled && !newCollapsed && !isSubscribed) {
                dispatch(subscribeVisitorsList());
            }

            return newCollapsed;
        });
    }, [ dispatch, isSubscribed, featureEnabled ]);

    useEffect(() => {
        if (featureEnabled && searchString) {
            setCollapsed(false);
            if (!isSubscribed) {
                dispatch(subscribeVisitorsList());
            }
        }
    }, [ searchString, dispatch, isSubscribed, featureEnabled ]);

    const itemData: IRowData = useMemo(() => {
        const defaultName = defaultRemoteDisplayName || 'Fellow Jitster';
        const normalizedSearch = normalizeAccents(searchString).toLowerCase();

        return {
            defaultName,
            visitors: visitors.filter(v =>
                normalizeAccents(v.name || defaultName).toLowerCase()
                    .includes(normalizedSearch))
        };
    }, [ defaultRemoteDisplayName, searchString, visitors ]);

    if (!shouldDisplayList) {
        return null;
    }

    return (
        <div className = { classes.container }>
            <div
                aria-expanded = { !collapsed }
                className = { classes.heading }
                onClick = { toggleCollapsed }
                onKeyDown = { onActivationKey(toggleCollapsed) }
                role = 'button'
                tabIndex = { 0 }>
                <span>{ t('participantsPane.headings.visitorsList', { count: visitorsCount }) }</span>
                <span className = { classes.arrowContainer }>
                    <Icon
                        size = { 14 }
                        src = { collapsed ? IconArrowDown : IconArrowUp } />
                </span>
            </div>
            {!collapsed && (
                <div className = { classes.listContainer }>
                    <AutoSizer>
                        { ({ height, width }) => (
                            <FixedSizeList
                                height = { Math.max(height, 200) }
                                itemCount = { itemData.visitors.length }
                                itemData = { itemData }
                                itemKey = { getVisitorKey }
                                itemSize = { ITEM_SIZE }
                                style = { LIST_STYLE }
                                width = { width }>
                                { VisitorRow }
                            </FixedSizeList>
                        )}
                    </AutoSizer>
                </div>
            )}
        </div>
    );
}
