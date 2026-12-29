import React from 'react';
import { Alert } from 'react-native';
import { connect } from 'react-redux';

import { translate } from '../../../../base/i18n/functions';
import JitsiScreen from '../../../../base/modal/components/JitsiScreen';
import { StyleType } from '../../../../base/styles/functions.any';
// eslint-disable-next-line lines-around-comment
// @ts-ignore
import googleApi from '../../../../google-api/googleApi.native';
import HeaderNavigationButton
    from '../../../../mobile/navigation/components/HeaderNavigationButton';
import { goBack }
    from '../../../../mobile/navigation/components/conference/ConferenceNavigationContainerRef';
import { setLiveStreamKey } from '../../../actions';
import logger from '../../../logger';
import AbstractStartLiveStreamDialog, { IProps, IState, _mapStateToProps } from '../AbstractStartLiveStreamDialog';

import GoogleSigninForm from './GoogleSigninForm';
import StreamKeyForm from './StreamKeyForm';
import StreamKeyPicker from './StreamKeyPicker';
import styles from './styles';

/**
 * A React Component for requesting a YouTube stream key to use for live
 * streaming of the current conference.
 */
class StartLiveStreamDialog extends AbstractStartLiveStreamDialog<IProps> {
    _broadcastRequestId = 0;

    /**
     * Constructor of the component.
     *
     * @inheritdoc
     */
    constructor(props: IProps) {
        super(props);

        // Bind event handlers so they are only bound once per instance.
        this._onStartPress = this._onStartPress.bind(this);
        this._onStreamKeyChangeNative
            = this._onStreamKeyChangeNative.bind(this);
        this._onStreamKeyPick = this._onStreamKeyPick.bind(this);
        this._onUserChanged = this._onUserChanged.bind(this);
    }

    /**
     * Implements React's {@link Component#componentDidMount()}. Invoked
     * immediately after this component is mounted.
     *
     * @inheritdoc
     * @returns {void}
     */
    override componentDidMount() {
        super.componentDidMount();

        const { navigation, t } = this.props;

        navigation.setOptions({
            headerRight: () => (
                <HeaderNavigationButton
                    accessibilityLabel = { t('dialog.start') }
                    label = { t('dialog.start') }
                    onPress = { this._onStartPress }
                    twoActions = { true } />
            )
        });
    }

    /**
     * Starts live stream session and goes back to the previous screen.
     *
     * @returns {void}
     */
    _onStartPress() {
        this._onSubmit() && goBack();
    }

    /**
     * Implements {@code Component}'s render.
     *
     * @inheritdoc
     */
    override render() {
        return (
            <JitsiScreen style = { styles.startLiveStreamContainer as StyleType }>
                <GoogleSigninForm
                    onUserChanged = { this._onUserChanged } />
                <StreamKeyPicker
                    broadcasts = { this.state.broadcasts }
                    onChange = { this._onStreamKeyPick } />
                <StreamKeyForm
                    onChange = { this._onStreamKeyChangeNative }
                    value = {
                        this.state.streamKey || this.props._streamKey || ''
                    } />
            </JitsiScreen>
        );
    }

    /**
     * Callback to handle stream key changes.
     *
     * FIXME: This is a temporary method to store the streaming key on mobile
     * for easier use, until the Google sign-in is implemented. We don't store
     * the key on web for security reasons (e.g. We don't want to have the key
     * stored if the used signed out).
     *
     * @private
     * @param {string} streamKey - The new key value.
     * @returns {void}
     */
    _onStreamKeyChangeNative(streamKey: string) {
        this.props.dispatch(setLiveStreamKey(streamKey));
        this._onStreamKeyChange(streamKey);
    }

    /**
     * Callback to be invoked when the user selects a stream from the picker.
     *
     * @private
     * @param {string} streamKey - The key of the selected stream.
     * @returns {void}
     */
    _onStreamKeyPick(streamKey: string) {
        this.setState({
            streamKey
        });
    }

    /**
     * A callback to be invoked when an authenticated user changes, so
     * then we can get (or clear) the YouTube stream key.
     *
     * @private
     * @param {?Object} response - The retrieved signin response.
     * @param {boolean} interactive - Whether the user pressed the sign-in button.
     * @returns {Promise<void>}
     */
    async _onUserChanged(response: Object | null | undefined, interactive: boolean) {
        const requestId = ++this._broadcastRequestId;
        const isCurrentRequest = () => this._isMounted && requestId === this._broadcastRequestId;
        const resetState = {
            broadcasts: undefined,
            streamKey: undefined
        };

        if (!response) {
            this._setStateIfMounted(resetState);

            return;
        }

        if (!this._isMounted) {
            return;
        }

        let errorKey = 'liveStreaming.error';
        let broadcasts: IState['broadcasts'];

        try {
            const tokens: { accessToken: string; } | undefined = await googleApi.getTokens();

            if (!tokens?.accessToken) {
                throw new Error('Missing Google access token');
            }

            if (!isCurrentRequest()) {
                return;
            }

            errorKey = 'liveStreaming.errorAPI';
            broadcasts = await googleApi.getYouTubeLiveStreams(tokens.accessToken);

            if (!broadcasts) {
                throw new Error('Missing YouTube broadcasts');
            }
        } catch (error) {
            logger.error('Failed to load YouTube broadcasts', error);

            if (isCurrentRequest()) {
                this._setStateIfMounted(resetState);

                if (interactive) {
                    const { t } = this.props;

                    Alert.alert(t('liveStreaming.unavailableTitle'), t(errorKey));
                }
            }

            return;
        }

        if (isCurrentRequest()) {
            this._setStateIfMounted({ broadcasts });
        }
    }
}

export default translate(connect(_mapStateToProps)(StartLiveStreamDialog));
