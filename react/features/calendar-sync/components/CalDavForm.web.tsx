import React, { FormEvent, useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';

import { IReduxState, IStore } from '../../app/types';
import Button from '../../base/ui/components/web/Button';
import Input from '../../base/ui/components/web/Input';
import { isEmbedded } from '../../base/util/embedUtils';
import { signIn } from '../actions.web';
import { CALDAV_ERROR_KEYS, CALENDAR_TYPE, ERRORS } from '../constants';

const useStyles = makeStyles()(theme => {
    return {
        form: {
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            gap: theme.spacing(3),
            marginTop: theme.spacing(4),
            maxWidth: '400px',
            padding: '2px',
            textAlign: 'left',
            width: '100%'
        },

        title: {
            ...theme.typography.bodyShortBold,
            margin: 0
        },

        error: {
            color: theme.palette.inputBottomLabelError,
            margin: 0
        }
    };
});

/**
 * Form to connect a CalDAV calendar.
 *
 * @returns {ReactElement}
 */
const CalDavForm = () => {
    const { classes } = useStyles();
    const { t } = useTranslation();
    const dispatch: IStore['dispatch'] = useDispatch();
    const defaultUrl = useSelector((state: IReduxState) => state['features/base/config'].calDav?.serverUrl) ?? '';

    // An embedding page can provide the storage, so it could suggest a server which collects passwords.
    const account = useSelector((state: IReduxState) =>
        isEmbedded() ? undefined : state['features/calendar-sync'].calDav);
    const [ serverUrl, setServerUrl ] = useState(account?.serverUrl ?? defaultUrl);
    const [ username, setUsername ] = useState(account?.username ?? '');

    // Never leaves this component except for signing in.
    const [ password, setPassword ] = useState('');
    const [ connecting, setConnecting ] = useState(false);
    const [ errorKey, setErrorKey ] = useState<string>();
    const addressRef = useRef<HTMLInputElement>(null);
    const passwordRef = useRef<HTMLInputElement>(null);

    const onSubmit = useCallback((event: FormEvent) => {
        event.preventDefault();

        if (connecting) {
            return;
        }

        setConnecting(true);
        setErrorKey(undefined);
        dispatch(signIn(CALENDAR_TYPE.CALDAV, {
            password,
            serverUrl,
            username: username.trim()
        })).catch(({ error }: { error: string; }) => {
            // The error is already logged by signIn.
            const isRefused = error === ERRORS.AUTH_FAILED;

            setErrorKey(isRefused
                ? 'calendarSync.error.calDavAuth' : CALDAV_ERROR_KEYS[error] ?? 'calendarSync.error.generic');
            (isRefused ? passwordRef : addressRef).current?.focus();
        })
            .finally(() => setConnecting(false));
    }, [ connecting, dispatch, password, serverUrl, username ]);

    // The fields are read-only instead of disabled while connecting, because a disabled field loses the focus.
    return (
        <form
            aria-labelledby = 'caldav-title'
            className = { classes.form }
            onSubmit = { onSubmit }>
            <p
                className = { classes.title }
                id = 'caldav-title'>
                { t('settings.calendar.calDav.title') }
            </p>
            <Input
                autoComplete = 'url'
                bottomLabel = { t('settings.calendar.calDav.addressHint') }
                id = 'caldav-address'
                label = { t('settings.calendar.calDav.address') }
                mode = 'url'
                name = 'url'
                onChange = { setServerUrl }
                readOnly = { connecting }
                ref = { addressRef }
                required = { true }
                value = { serverUrl } />
            <Input
                autoComplete = 'username'
                id = 'caldav-username'
                label = { t('settings.calendar.calDav.username') }
                name = 'username'
                onChange = { setUsername }
                readOnly = { connecting }
                required = { true }
                value = { username } />
            <Input
                autoComplete = 'current-password'
                id = 'caldav-password'
                label = { t('settings.calendar.calDav.password') }
                name = 'password'
                onChange = { setPassword }
                readOnly = { connecting }
                ref = { passwordRef }
                required = { true }
                type = 'password'
                value = { password } />
            { errorKey && <p
                className = { classes.error }
                role = 'alert'>
                { t(errorKey) }
            </p> }
            <Button
                disabled = { connecting }
                id = 'caldav-connect'
                isSubmit = { true }
                label = { t(`settings.calendar.calDav.${connecting ? 'connecting' : 'connect'}`) } />
        </form>
    );
};

export default CalDavForm;
