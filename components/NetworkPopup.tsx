import React from 'react';
import { Dimensions, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Line, Marker, Polygon, Text as SvgText } from 'react-native-svg';

const { width: screenWidth, height: screenHeight } = Dimensions.get('window');

// 인터페이스 정의: 테이블 행 데이터 타입
export interface SuspiciousRow {
  id: string;
  sender: string;
  amount: number;
  riskScore: number;
  status: '의심' | '동결 후보';
}

// Transaction 인터페이스
interface Transaction {
  tx_id: number;
  event_time: string;
  risk: { score: number; label: string; model_prob: number; rule_score: number };
  network: { nodes: { id: string; type: string; conc?: number }[]; edges: { source: string; target: string; type: string; amount?: number }[] };
}

// Node와 Edge 인터페이스
interface Node {
  id: string;
  label: string;
  x: number;
  y: number;
  color: string;
}
interface Edge {
  from: string;
  to: string;
  label: string;
  color: string;
}

// NetworkPopup props 타입 정의
interface NetworkPopupProps {
  visible: boolean;
  rowData: SuspiciousRow | null;
  transaction: Transaction | null;
  onClose: (rowId: string) => void;
  zIndex?: number;
  onInteraction?: (rowId: string) => void;
}

const NetworkPopup: React.FC<NetworkPopupProps> = ({ visible, rowData, transaction, onClose, zIndex = 1010, onInteraction }) => {
  if (!visible || !rowData || !transaction) return null;

  // 독립적인 위치 관리
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  // 팬 제스처 정의 (드래그 시작 시 zIndex 최상위로, network 유형만)
  const panGesture = Gesture.Pan()
    .onBegin(() => {
      'worklet';
      if (onInteraction && rowData) {
        runOnJS(onInteraction)(rowData.id);
      }
    })
    .onStart(() => {
      'worklet';
      startX.value = translateX.value;
      startY.value = translateY.value;
    })
    .onUpdate((event) => {
      'worklet';
      translateX.value = startX.value + event.translationX;
      translateY.value = startY.value + event.translationY;
    });

  const animatedStyle = useAnimatedStyle(() => {
    'worklet';
    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
      ],
    };
  });

  const handleClose = () => {
    if (rowData && onClose) {
      onClose(rowData.id);
    }
  };

  const modalContainerStyle = {
    ...styles.modalContainer,
    zIndex: zIndex,
  };

  // 동적 네트워크 데이터 생성
  const networkGraphData: Node[] = transaction.network.nodes.map((node, index) => ({
    id: node.id,
    label: node.type,
    x: 60 + index * 100, // 수평 배치, 간격 100
    y: 100,
    color: node.type === '송금자' ? '#FFD700' : node.type === '수취자' ? '#FFA500' : '#FF6347',
  }));

  const networkGraphEdges: Edge[] = transaction.network.edges.map((edge, index) => ({
    from: edge.source,
    to: edge.target,
    label: edge.amount ? `${edge.type} (${Math.round(edge.amount)}원)` : edge.type,
    color: '#6E6E6E',
  }));

  // 디버깅 로그
  console.log('NetworkPopup - transaction:', transaction);
  console.log('NetworkPopup - networkGraphData:', networkGraphData);
  console.log('NetworkPopup - networkGraphEdges:', networkGraphEdges);

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={[modalContainerStyle, animatedStyle]}>
        <View style={styles.headerHandle}>
          <Text style={styles.handleIcon}>≡</Text>
          <Text style={styles.modalTitle}>자금 흐름 네트워크 (TX{transaction.tx_id})</Text>
          <TouchableOpacity style={styles.closeButton} onPress={handleClose}>
            <Text style={styles.closeButtonText}>닫기</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.modalContent}>
          <View style={styles.graphContainer}>
            <Svg width={450} height={200}>
              <Defs>
                <Marker
                  id="arrowhead"
                  markerWidth="10"
                  markerHeight="7"
                  refX="9"
                  refY="3.5"
                  orient="auto"
                >
                  <Polygon points="0 0, 10 3.5, 0 7" fill="#6E6E6E" />
                </Marker>
              </Defs>
              <G>
                {networkGraphData.length > 0 ? (
                  networkGraphData.map((node) => (
                    <G key={node.id}>
                      <Circle
                        cx={node.x}
                        cy={node.y}
                        r={20}
                        fill={node.color}
                        stroke="#333"
                        strokeWidth={2}
                      />
                      <SvgText
                        x={node.x}
                        y={node.y + 25}
                        fill="#E0E0E0"
                        fontSize={12}
                        textAnchor="middle"
                        fontWeight="bold"
                      >
                        {node.label}
                      </SvgText>
                    </G>
                  ))
                ) : (
                  <SvgText x="225" y="100" fill="#E0E0E0" fontSize={14} textAnchor="middle">
                    네트워크 데이터 없음
                  </SvgText>
                )}
                {networkGraphEdges.length > 0 ? (
                  networkGraphEdges.map((edge, index) => {
                    const fromNode = networkGraphData.find(n => n.id === edge.from);
                    const toNode = networkGraphData.find(n => n.id === edge.to);
                    if (fromNode && toNode) {
                      return (
                        <G key={index}>
                          <Line
                            x1={fromNode.x}
                            y1={fromNode.y}
                            x2={toNode.x}
                            y2={toNode.y}
                            stroke={edge.color}
                            strokeWidth={3}
                            strokeDasharray="5,5"
                            markerEnd="url(#arrowhead)"
                          />
                          <SvgText
                            x={(fromNode.x + toNode.x) / 2}
                            y={(fromNode.y + toNode.y) / 2 - 10}
                            fill="#E0E0E0"
                            fontSize={10}
                            textAnchor="middle"
                          >
                            {edge.label}
                          </SvgText>
                        </G>
                      );
                    }
                    return null;
                  })
                ) : null}
              </G>
            </Svg>
          </View>
        </View>
      </Animated.View>
    </GestureDetector>
  );
};

const styles = StyleSheet.create({
  modalContainer: {
    position: 'absolute',
    top: screenHeight / 4,
    left: screenWidth / 4,
    width: screenWidth / 2,
    minHeight: screenHeight / 2.5,
    backgroundColor: '#2E2E2E',
    borderRadius: 12,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    cursor: 'grab',
  },
  headerHandle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    backgroundColor: '#3A3A3A',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  handleIcon: {
    color: '#E0E0E0',
    fontSize: 20,
    marginRight: 10,
  },
  modalTitle: {
    color: '#E0E0E0',
    fontSize: 16,
    fontWeight: 'bold',
  },
  modalContent: {
    flex: 1,
    padding: 20,
    justifyContent: 'space-between',
  },
  graphContainer: {
    marginVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#4A4A4A',
    borderRadius: 8,
    padding: 10,
    backgroundColor: '#1E1E1E',
  },
  closeButton: {
    backgroundColor: '#FF6347',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  closeButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 'bold',
  },
});

export default NetworkPopup;