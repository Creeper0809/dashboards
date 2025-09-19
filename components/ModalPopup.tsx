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
  explanation: { reason: string; history: string };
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

// ModalPopup props 타입 정의
interface ModalPopupProps {
  visible: boolean;
  rowData: SuspiciousRow | null;
  transaction: Transaction | null;
  onClose: (rowId: string) => void;
  zIndex?: number;
  onInteraction?: (rowId: string) => void;
  onGraphClick?: (rowId: string) => void;
}

const ModalPopup: React.FC<ModalPopupProps> = ({ visible, rowData, transaction, onClose, zIndex = 1000, onInteraction, onGraphClick }) => {
  if (!visible || !rowData || !transaction) return null;

  // 독립적인 위치 관리
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  // 팬 제스처 정의 (드래그 시작 시 zIndex 최상위로, modal 유형만)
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

  // 액션 버튼 핸들러
  const handleFactCheck = () => {
    console.log('사실확인 요청:', rowData.id);
  };

  const handleFreeze = () => {
    console.log('동결실행:', rowData.id);
  };

  const handleUnfreeze = () => {
    console.log('해제:', rowData.id);
  };

  const modalContainerStyle = {
    ...styles.modalContainer,
    zIndex: zIndex,
  };

  // 동적 네트워크 데이터 생성
  const miniGraphData: Node[] = transaction.network.nodes.map((node, index) => ({
    id: node.id,
    label: node.type,
    x: 80 + index * 100, // 수평 배치, 간격 100
    y: 80,
    color: node.type === '송금자' ? '#FFD700' : node.type === '수취자' ? '#FFA500' : '#FF6347',
  }));

  const miniGraphEdges: Edge[] = transaction.network.edges.map((edge, index) => ({
    from: edge.source,
    to: edge.target,
    label: edge.amount ? `${edge.type} (${Math.round(edge.amount)}원)` : edge.type,
    color: '#6E6E6E',
  }));

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={[modalContainerStyle, animatedStyle]}>
        <View style={styles.headerHandle}>
          <Text style={styles.handleIcon}>≡</Text>
          <Text style={styles.modalTitle}>거래 세부 정보 (TX{transaction.tx_id})</Text>
          <TouchableOpacity style={styles.closeButton} onPress={handleClose}>
            <Text style={styles.closeButtonText}>닫기</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.modalContent}>
          <Text style={styles.modalText}>ID: {rowData.id}</Text>
          <Text style={styles.modalText}>수취자: {rowData.sender}</Text>
          <Text style={styles.modalText}>금액: {rowData.amount.toLocaleString()} 원</Text>
          <Text style={styles.modalText}>위험도: {rowData.riskScore}</Text>
          <Text style={styles.modalText}>상태: {rowData.status}</Text>
          {/* 의심 이유 */}
          <Text style={styles.sectionTitle}>의심 분류 이유:</Text>
          <Text style={styles.modalText}>{transaction.explanation.reason || '데이터 없음'}</Text>
          {/* 과거 거래 이력 요약 */}
          <Text style={styles.sectionTitle}>과거 거래 이력 요약:</Text>
          <Text style={styles.modalText}>{transaction.explanation.history || '데이터 없음'}</Text>
          {/* 계좌 네트워크 요약 그래프 (클릭 가능) */}
          <Text style={styles.sectionTitle}>계좌 네트워크 요약:</Text>
          <View style={styles.graphContainer}>
            <Svg
              width={350}
              height={120}
              onPress={(e) => {
                e.stopPropagation();
                if (onGraphClick && rowData) {
                  console.log('그래프 클릭, rowId:', rowData.id);
                  onGraphClick(rowData.id);
                }
              }}
            >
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
                {miniGraphData.map((node) => (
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
                ))}
                {miniGraphEdges.map((edge, index) => {
                  const fromNode = miniGraphData.find(n => n.id === edge.from);
                  const toNode = miniGraphData.find(n => n.id === edge.to);
                  if (fromNode && toNode) {
                    return (
                      <G key={index}>
                        <Line
                          x1={fromNode.x}
                          y1={fromNode.y}
                          x2={toNode.x}
                          y2={toNode.y}
                          stroke={edge.color}
                          strokeWidth={2}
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
                })}
              </G>
            </Svg>
          </View>
          {/* 액션 버튼 */}
          <View style={styles.actionButtons}>
            <TouchableOpacity style={styles.actionButton} onPress={handleFactCheck}>
              <Text style={styles.actionButtonText}>사실확인 요청</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionButton} onPress={handleFreeze}>
              <Text style={styles.actionButtonText}>동결실행</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionButton} onPress={handleUnfreeze}>
              <Text style={styles.actionButtonText}>해제</Text>
            </TouchableOpacity>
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
  modalText: {
    color: '#E0E0E0',
    fontSize: 15,
    marginBottom: 12,
  },
  sectionTitle: {
    color: '#FFD700',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 8,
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
  actionButtons: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 20,
  },
  actionButton: {
    backgroundColor: '#FFD700',
    paddingVertical: 10,
    paddingHorizontal: 15,
    borderRadius: 8,
    alignItems: 'center',
    flex: 1,
    marginHorizontal: 5,
  },
  actionButtonText: {
    color: '#1E1E1E',
    fontSize: 14,
    fontWeight: 'bold',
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

export default ModalPopup;