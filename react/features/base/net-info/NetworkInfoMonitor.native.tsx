import { type NetInfoConfiguration, useNetInfoInstance } from '@react-native-community/netinfo';
import { useEffect, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { IReduxState, IStore } from '../../app/types';
import { buildConfigURL } from '../config/buildConfigURL';

import { setNetworkInfo } from './actions';
import logger from './logger';

/**
 * Monitors network changes using the current deployment for reachability checks.
 *
 * @returns {null}
 */
export default function NetworkInfoMonitor() {
    const dispatch = useDispatch<IStore['dispatch']>();
    const locationURL = useSelector((state: IReduxState) =>
        state['features/base/config'].locationURL ?? state['features/base/connection'].locationURL);
    const reachabilityUrl = locationURL && buildConfigURL(locationURL);
    const configuration = useMemo<Partial<NetInfoConfiguration> | undefined>(() => reachabilityUrl ? {
        reachabilityMethod: 'HEAD',
        reachabilityUrl,
        reachabilityTest: async (response: Response) => response.ok
    } : undefined, [ reachabilityUrl ]);

    // Wait for navigation to resolve the server URL before starting the checker.
    const { netInfo } = useNetInfoInstance(!configuration, configuration);

    useEffect(() => {
        const { details, isConnected, isInternetReachable, type } = netInfo;

        if (isConnected === null) {
            return;
        }

        const networkInfo = {
            details,
            isOnline: Boolean(isInternetReachable),
            networkType: type
        };

        logger.info('Network changed', JSON.stringify(networkInfo));
        dispatch(setNetworkInfo(networkInfo));
    }, [ dispatch, netInfo ]);

    return null;
}
