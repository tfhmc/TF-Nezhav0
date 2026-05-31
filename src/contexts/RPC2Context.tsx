import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { RPC2Client } from "../lib/rpc2";
import type { RPC2ConnectionStateType } from "../types/rpc2";

interface RPC2ContextType {
  client: RPC2Client;
  connectionState: RPC2ConnectionStateType;
  isConnected: boolean;
  error: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
}

const RPC2Context = createContext<RPC2ContextType | undefined>(undefined);

let rpc2Singleton: RPC2Client | null = null;
let rpc2RefCount = 0;

export const RPC2Provider: React.FC<{ children: React.ReactNode; enabled?: boolean }> = ({
  children,
  enabled = true,
}) => {
  const [client] = useState(() => {
    if (!rpc2Singleton) {
      // Disable eager WS connection; connect is controlled by provider `enabled`.
      rpc2Singleton = new RPC2Client("/api/rpc2", { autoConnect: false });
    }
    return rpc2Singleton;
  });
  const [connectionState, setConnectionState] = useState(client.state);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    rpc2RefCount++;
    client.setEventListeners({
      onConnect: () => {
        setConnectionState(client.state);
        setError(null);
      },
      onDisconnect: () => {
        setConnectionState(client.state);
      },
      onError: (err) => {
        setError(err.message);
        setConnectionState(client.state);
      },
      onReconnecting: () => {
        setConnectionState(client.state);
      },
    });

    return () => {
      client.setEventListeners({});
      rpc2RefCount = Math.max(0, rpc2RefCount - 1);
      if (rpc2RefCount === 0) {
        client.disconnect();
      }
    };
  }, [client]);

  useEffect(() => {
    if (enabled) {
      client.connect().catch((err) => {
        setError(err instanceof Error ? err.message : "RPC2 connect failed");
      });
    } else {
      client.disconnect();
      setError(null);
      setConnectionState(client.state);
    }
  }, [enabled, client]);

  const connect = async () => {
    try {
      setError(null);
      await client.connect();
    } catch (err) {
      setError(err instanceof Error ? err.message : "连接失败");
      throw err;
    }
  };

  const disconnect = () => {
    client.disconnect();
  };

  const isConnected = connectionState === "connected";

  return (
    <RPC2Context.Provider
      value={{
        client,
        connectionState,
        isConnected,
        error,
        connect,
        disconnect,
      }}
    >
      {children}
    </RPC2Context.Provider>
  );
};

export const useRPC2 = (): RPC2ContextType => {
  const context = useContext(RPC2Context);
  if (context === undefined) {
    throw new Error("useRPC2 must be used within RPC2Provider");
  }
  return context;
};

export const useRPC2Call = () => {
  const { client, isConnected } = useRPC2();

  const call = useCallback(
    <TParams = any, TResult = any>(
      method: string,
      params?: TParams,
      options?: any,
    ): Promise<TResult> => client.call(method, params, options),
    [client],
  );

  const callViaWebSocket = useCallback(
    <TParams = any, TResult = any>(
      method: string,
      params?: TParams,
      options?: any,
    ): Promise<TResult> => client.callViaWebSocket(method, params, options),
    [client],
  );

  const callViaHTTP = useCallback(
    <TParams = any, TResult = any>(
      method: string,
      params?: TParams,
      options?: any,
    ): Promise<TResult> => client.callViaHTTP(method, params, options),
    [client],
  );

  const batchCall = useCallback(
    (requests: Array<{ method: string; params?: any; notification?: boolean }>) =>
      client.batchCall(requests),
    [client],
  );

  return {
    call,
    callViaWebSocket,
    callViaHTTP,
    batchCall,
    isConnected,
  };
};
